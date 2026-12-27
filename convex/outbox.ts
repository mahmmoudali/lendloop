import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { utcToday } from "./lib/dates";
import { firstName } from "./lib/names";
import { signedHeaders } from "./lib/signing";
import type { EventType, LoanStatus } from "./validators";

/**
 * Delivery of loan notifications to n8n.
 *
 * "n8n accepted the webhook" is not the same as "the neighbor was told". An
 * event only becomes `sent` when n8n writes that back (see automation.ts).
 * Until then it is retried, and after MAX_ATTEMPTS it is `failed`, which
 * admins see in the app.
 */

const MINUTE = 60 * 1000;
export const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [0.5 * MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE];
/** How long one n8n execution may hold an event before others may retry. */
export const LEASE_MS = 10 * MINUTE;
/** Longer than the longest backoff, so the sweep never races a retry. */
const STALE_QUEUED_MS = 15 * MINUTE;

type NotificationType = Exclude<EventType, "overdue_reminder">;

/** Call in the same mutation that changes the loan. */
export async function enqueueEvent(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  type: NotificationType,
) {
  const eventId = await ctx.db.insert("automationEvents", {
    loanId,
    type,
    status: "queued",
    dedupeKey: `${loanId}:${type}`,
    failedAttempts: 0,
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.outbox.dispatch, { eventId });
}

/**
 * The one way to change a loan's status. The change, the borrower's unread
 * mark and the notification are saved together, so no path can forget one.
 */
export async function transitionLoan(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  change: Partial<Doc<"loans">> & { status: LoanStatus },
  event: NotificationType,
) {
  await ctx.db.patch("loans", loanId, {
    ...change,
    borrowerUnread: RECIPIENT[event] === "borrower",
  });
  await enqueueEvent(ctx, loanId, event);
}

/** What the two people on a loan may see: no error details, no recipient. */
export async function recentActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(3);
  return events.map((event) => ({
    _id: event._id,
    type: event.type,
    status: event.status,
    at: event.sentAt ?? event.updatedAt,
  }));
}

/** The lender hears about borrower actions, and the other way round. */
const RECIPIENT: Record<NotificationType, "owner" | "borrower"> = {
  loan_requested: "owner",
  loan_cancelled: "owner",
  loan_approved: "borrower",
  loan_declined: "borrower",
  loan_return_reported: "owner",
  loan_return_rejected: "borrower",
  loan_returned: "borrower",
};

/**
 * Builds the webhook payload: one recipient and the facts for one short
 * message. The other person's first name is included only where the
 * lender needs to know who it is about, and the price only where it matters. Pickup
 * notes can hold an address, so they stay in the app.
 */
export const getPayload = internalQuery({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, args) => {
    const event = await ctx.db.get("automationEvents", args.eventId);
    if (event?.status !== "queued" || event.type === "overdue_reminder") {
      return null;
    }
    const loan = await ctx.db.get("loans", event.loanId);
    if (!loan) return null;
    const toOwner = RECIPIENT[event.type] === "owner";
    const recipient = await ctx.db.get(
      "users",
      toOwner ? loan.ownerId : loan.borrowerId,
    );
    if (!recipient) return null;
    const requester =
      event.type === "loan_requested" || event.type === "loan_return_reported"
        ? await ctx.db.get("users", loan.borrowerId)
        : null;
    const showsPrice =
      event.type === "loan_requested" || event.type === "loan_approved";
    return {
      eventId: event._id,
      type: event.type,
      recipient: {
        email: recipient.email,
        firstName: firstName(recipient.name),
      },
      loan: {
        toolName: loan.toolName,
        startDate: loan.startDate,
        endDate: loan.endDate,
        ...(showsPrice && { totalCents: loan.totalCents ?? 0 }),
      },
      ...(requester && { requesterFirstName: firstName(requester.name) }),
    };
  },
});

export const dispatch = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, args): Promise<null> => {
    const payload = await ctx.runQuery(internal.outbox.getPayload, args);
    if (!payload) return null;

    const body = JSON.stringify(payload);
    let error: string;
    try {
      const response = await fetch(env.N8N_LOAN_EVENTS_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await signedHeaders(
            env.CONVEX_TO_N8N_SECRET,
            "loan-event",
            body,
          )),
        },
        body,
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return null;
      error = `n8n webhook answered ${response.status}`;
    } catch (cause) {
      error = `n8n webhook unreachable: ${
        cause instanceof Error ? cause.message : "unknown error"
      }`;
    }
    console.error(`Dispatch of ${args.eventId} failed. ${error}`);
    await ctx.runMutation(internal.outbox.dispatchFailed, { ...args, error });
    return null;
  },
});

export const dispatchFailed = internalMutation({
  args: { eventId: v.id("automationEvents"), error: v.string() },
  handler: async (ctx, args) => {
    const event = await ctx.db.get("automationEvents", args.eventId);
    // If n8n already claimed it, only the response got lost. Let n8n finish.
    if (event?.status !== "queued") return null;
    await recordFailure(ctx, event, args.error);
    return null;
  },
});

/** Retry with backoff, or give up loudly. */
export async function recordFailure(
  ctx: MutationCtx,
  event: Doc<"automationEvents">,
  error: string,
) {
  const failedAttempts = event.failedAttempts + 1;
  // Reminders are not pushed through the webhook. A failed one is offered
  // again the next time the reminder workflow runs.
  const retry =
    event.type !== "overdue_reminder" && failedAttempts < MAX_ATTEMPTS;
  await ctx.db.patch("automationEvents", event._id, {
    status: retry ? "queued" : "failed",
    failedAttempts,
    lastError: error.slice(0, 300),
    claimedBy: undefined,
    updatedAt: Date.now(),
  });
  if (retry) {
    await ctx.scheduler.runAfter(
      BACKOFF_MS[failedAttempts - 1],
      internal.outbox.dispatch,
      { eventId: event._id },
    );
  }
}

/**
 * Runs from a cron. Catches events that went quiet: n8n accepted them and then
 * crashed, or a scheduled dispatch was lost.
 */
export const sweepStale = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const limits = [
      ["processing", LEASE_MS, "n8n picked this up but never confirmed it"],
      ["queued", STALE_QUEUED_MS, "n8n never picked this up"],
    ] as const;
    for (const [status, maxAge, error] of limits) {
      const stale = await ctx.db
        .query("automationEvents")
        .withIndex("by_status_and_updated", (q) =>
          q.eq("status", status).lt("updatedAt", now - maxAge),
        )
        .take(100);
      for (const event of stale) await recordFailure(ctx, event, error);
    }
    return null;
  },
});

export function isOverdue(loan: Doc<"loans"> | null, today = utcToday()) {
  // While the lender still has to confirm a return, reminding the borrower
  // makes no sense. If the lender says it never arrived, reminders resume.
  return (
    loan?.status === "approved" &&
    loan.endDate < today &&
    loan.returnReportedAt === undefined
  );
}
