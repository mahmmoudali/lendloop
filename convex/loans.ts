import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { findConflict, openLoans, overlaps } from "./lib/availability";
import { addDays, assertDate, daysBetween, utcToday } from "./lib/dates";
import { appError } from "./lib/errors";
import {
  userMutation,
  userQuery,
  type UserMutationCtx,
} from "./lib/functions";
import { firstName } from "./lib/names";
import { enqueueEvent, recentActivity } from "./outbox";

const LIST_LIMIT = 100;
const MAX_LOAN_DAYS = 30;
const MAX_DAYS_AHEAD = 90;
/** Every request emails someone, so cap how many one person can send. */
const MAX_REQUESTS_PER_DAY = 20;

/**
 * Loads a loan the caller takes part in. For anyone else the loan "does not
 * exist", so guessing ids reveals nothing. Admins get no bypass here: they can
 * see every loan but cannot act on one for somebody else.
 */
async function getLoanAs(
  ctx: UserMutationCtx,
  loanId: Id<"loans">,
  party: "owner" | "borrower",
) {
  const loan = await ctx.db.get("loans", loanId);
  const partyId = party === "owner" ? loan?.ownerId : loan?.borrowerId;
  if (!loan || partyId !== ctx.user._id) {
    throw appError("NOT_FOUND", "That request could not be found.");
  }
  return loan;
}

function assertPending(loan: Doc<"loans">) {
  if (loan.status !== "pending") {
    throw appError("CONFLICT", `This request is already ${loan.status}.`);
  }
}

export const request = userMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const tool = await ctx.db.get("tools", toolId);
    if (!tool) throw appError("NOT_FOUND", "That listing no longer exists.");
    if (tool.ownerId === ctx.user._id) {
      throw appError("INVALID", "You can't borrow your own tool.");
    }

    assertDate(startDate);
    assertDate(endDate);
    const today = utcToday();
    // One day of slack, because "today" can still be yesterday in UTC terms.
    if (startDate < addDays(today, -1)) {
      throw appError("INVALID", "The start date is in the past.");
    }
    if (startDate > addDays(today, MAX_DAYS_AHEAD)) {
      throw appError(
        "INVALID",
        `You can request up to ${MAX_DAYS_AHEAD} days ahead.`,
      );
    }
    if (endDate < startDate) {
      throw appError("INVALID", "The end date must be after the start date.");
    }
    if (daysBetween(startDate, endDate) >= MAX_LOAN_DAYS) {
      throw appError("INVALID", `Loans can last up to ${MAX_LOAN_DAYS} days.`);
    }

    const range = { startDate, endDate };
    if (findConflict(await openLoans(ctx, toolId), range, today)) {
      throw appError("CONFLICT", "The tool is already booked on those dates.");
    }

    const recent = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) =>
        q
          .eq("borrowerId", ctx.user._id)
          .gt("_creationTime", Date.now() - 24 * 60 * 60 * 1000),
      )
      .take(MAX_REQUESTS_PER_DAY);
    if (recent.length === MAX_REQUESTS_PER_DAY) {
      throw appError("RATE_LIMITED", "Too many requests today. Try tomorrow.");
    }

    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_and_status", (q) =>
        q.eq("toolId", toolId).eq("status", "pending"),
      )
      .collect();
    if (pending.some((loan) => loan.borrowerId === ctx.user._id)) {
      throw appError(
        "CONFLICT",
        "You already have a pending request for this tool.",
      );
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      ownerId: tool.ownerId,
      borrowerId: ctx.user._id,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueueEvent(ctx, loanId, "loan_requested");
    return loanId;
  },
});

export const approve = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    assertPending(loan);
    const today = utcToday();
    if (loan.endDate < today) {
      throw appError("CONFLICT", "The requested dates have already passed.");
    }
    if (findConflict(await openLoans(ctx, loan.toolId), loan, today)) {
      throw appError("CONFLICT", "The tool is already booked on those dates.");
    }
    await ctx.db.patch("loans", loan._id, { status: "approved" });
    await enqueueEvent(ctx, loan._id, "loan_approved");

    // Requests that can no longer be fulfilled get an answer right away.
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_and_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "pending"),
      )
      .collect();
    for (const other of pending.filter((other) => overlaps(other, loan))) {
      await ctx.db.patch("loans", other._id, { status: "declined" });
      await enqueueEvent(ctx, other._id, "loan_declined");
    }
    return null;
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    assertPending(loan);
    await ctx.db.patch("loans", loan._id, { status: "declined" });
    await enqueueEvent(ctx, loan._id, "loan_declined");
    return null;
  },
});

/** Borrowers can back out until the loan starts. */
export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "borrower");
    const upcoming = loan.status === "approved" && loan.startDate > utcToday();
    if (loan.status !== "pending" && !upcoming) {
      throw appError("CONFLICT", "This request can no longer be cancelled.");
    }
    await ctx.db.patch("loans", loan._id, { status: "cancelled" });
    await enqueueEvent(ctx, loan._id, "loan_cancelled");
    return null;
  },
});

/**
 * Only the lender can confirm a return. If borrowers could, they could also
 * silence their own overdue reminders.
 */
export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    if (loan.status !== "approved") {
      throw appError("CONFLICT", "Only an approved loan can be returned.");
    }
    await ctx.db.patch("loans", loan._id, {
      status: "returned",
      returnedAt: Date.now(),
    });
    await enqueueEvent(ctx, loan._id, "loan_returned");
    return null;
  },
});

async function present(
  ctx: QueryCtx,
  loan: Doc<"loans">,
  counterpartId: Id<"users">,
) {
  const counterpart = await ctx.db.get("users", counterpartId);
  return {
    _id: loan._id,
    toolName: loan.toolName,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    counterpartName: firstName(counterpart?.name),
    activity: await recentActivity(ctx, loan._id),
  };
}

/** "My requests": loans where the caller is the borrower. */
export const listMine = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(
      loans.map((loan) => present(ctx, loan, loan.ownerId)),
    );
  },
});

/** "Incoming requests": loans of the caller's own tools. */
export const listIncoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(
      loans.map((loan) => present(ctx, loan, loan.borrowerId)),
    );
  },
});
