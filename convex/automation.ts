import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { daysBetween, utcToday } from "./lib/dates";
import { firstName } from "./lib/names";
import { isOverdue, LEASE_MS, recordFailure } from "./outbox";

/**
 * The Convex side of what n8n may do, reachable only through the signed routes
 * in http.ts. Every mutation is safe to repeat.
 */

export const REMINDER_WORKFLOW = "overdue-reminders";
const REMINDER_BATCH = 100;

function hasLiveLease(event: Doc<"automationEvents">) {
  return (
    event.status === "processing" && event.updatedAt > Date.now() - LEASE_MS
  );
}

/**
 * Returns today's outstanding reminders. The first call of the day creates one
 * event per overdue loan; later calls find the same events through their
 * dedupe key and leave out those already sent.
 */
export const startReminderRun = internalMutation({
  args: {},
  handler: async (ctx) => {
    await recordHeartbeat(ctx, REMINDER_WORKFLOW);
    const today = utcToday();
    const reminders = [];
    const overdue = ctx.db
      .query("loans")
      .withIndex("by_status_and_end", (q) =>
        q.eq("status", "approved").lt("endDate", today),
      );
    for await (const loan of overdue) {
      if (!isOverdue(loan, today)) continue;
      const dedupeKey = `${loan._id}:overdue_reminder:${today}`;
      const existing = await ctx.db
        .query("automationEvents")
        .withIndex("by_dedupe_key", (q) => q.eq("dedupeKey", dedupeKey))
        .unique();
      if (
        existing &&
        (existing.status === "sent" ||
          existing.status === "skipped" ||
          hasLiveLease(existing))
      ) {
        continue;
      }
      const borrower = await ctx.db.get("users", loan.borrowerId);
      if (!borrower) continue;
      const eventId =
        existing?._id ??
        (await ctx.db.insert("automationEvents", {
          loanId: loan._id,
          type: "overdue_reminder",
          status: "queued",
          dedupeKey,
          failedAttempts: 0,
          updatedAt: Date.now(),
        }));
      reminders.push({
        eventId,
        recipient: {
          email: borrower.email,
          firstName: firstName(borrower.name),
        },
        loan: {
          toolName: loan.toolName,
          endDate: loan.endDate,
          daysOverdue: daysBetween(loan.endDate, today),
        },
      });
      if (reminders.length === REMINDER_BATCH) break;
    }
    return { reminders };
  },
});

/**
 * n8n must claim an event right before sending. Only one execution can hold an
 * event, so duplicate webhooks and overlapping runs send one message. Asking
 * again from the same execution succeeds, which makes the call retryable.
 */
export const claim = internalMutation({
  args: { eventId: v.string(), executionId: v.string() },
  handler: async (ctx, args) => {
    const event = await findEvent(ctx, args.eventId);
    if (!event || event.status === "sent" || event.status === "skipped") {
      return { claimed: false };
    }
    if (hasLiveLease(event) && event.claimedBy !== args.executionId) {
      return { claimed: false };
    }
    // The tool may have come back since the list was fetched.
    if (
      event.type === "overdue_reminder" &&
      !isOverdue(await ctx.db.get("loans", event.loanId))
    ) {
      await ctx.db.patch("automationEvents", event._id, {
        status: "skipped",
        updatedAt: Date.now(),
      });
      return { claimed: false };
    }
    await ctx.db.patch("automationEvents", event._id, {
      status: "processing",
      claimedBy: args.executionId,
      updatedAt: Date.now(),
    });
    return { claimed: true };
  },
});

export const recordResult = internalMutation({
  args: {
    eventId: v.string(),
    executionId: v.string(),
    outcome: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const event = await findEvent(ctx, args.eventId);
    // `sent` is final: a repeated or late write-back changes nothing.
    if (!event || event.status === "sent") return { recorded: false };

    if (args.outcome === "sent") {
      const now = Date.now();
      await ctx.db.patch("automationEvents", event._id, {
        status: "sent",
        sentAt: now,
        updatedAt: now,
        claimedBy: undefined,
        lastError: undefined,
      });
      return { recorded: true };
    }
    // Only the current holder can report a failure, so repeating the report
    // does not count as a second failed attempt.
    if (
      event.status !== "processing" ||
      event.claimedBy !== args.executionId
    ) {
      return { recorded: false };
    }
    await recordFailure(ctx, event, args.error ?? "n8n could not send it");
    return { recorded: true };
  },
});

export const recordWorkflowError = internalMutation({
  args: {
    executionId: v.string(),
    workflowName: v.string(),
    nodeName: v.string(),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("workflowErrors")
      .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
      .first();
    if (existing) return { recorded: false };
    await ctx.db.insert("workflowErrors", {
      executionId: args.executionId.slice(0, 100),
      workflowName: args.workflowName.slice(0, 100),
      nodeName: args.nodeName.slice(0, 100),
      message: args.message.slice(0, 300),
    });
    return { recorded: true };
  },
});

async function findEvent(ctx: MutationCtx, eventId: string) {
  const id = ctx.db.normalizeId("automationEvents", eventId);
  return id && (await ctx.db.get("automationEvents", id));
}

async function recordHeartbeat(ctx: MutationCtx, name: string) {
  const existing = await ctx.db
    .query("heartbeats")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (existing) {
    await ctx.db.patch("heartbeats", existing._id, { lastSeenAt: Date.now() });
  } else {
    await ctx.db.insert("heartbeats", { name, lastSeenAt: Date.now() });
  }
}
