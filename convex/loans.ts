import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { findConflict, openLoans, overlaps } from "./lib/availability";
import { addDays, assertDate, utcToday } from "./lib/dates";
import { appError } from "./lib/errors";
import { userMutation, userQuery, type UserMutationCtx } from "./lib/functions";
import { firstName } from "./lib/names";
import { borrowerReputation } from "./lib/reputation";
import { loanDays, priceLoan } from "./lib/pricing";
import { openRequests } from "./lib/requests";
import { enqueueEvent, recentActivity, transitionLoan } from "./outbox";

const LIST_LIMIT = 100;
const MAX_LOAN_DAYS = 30;
const MAX_NOTE_CHARS = 300;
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
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    /** Total for the whole loan. Leave out to accept the listed price. */
    offerCents: v.optional(v.number()),
  },
  handler: async (ctx, { toolId, startDate, endDate, offerCents }) => {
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
    if (loanDays(startDate, endDate) > MAX_LOAN_DAYS) {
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

    if ((await openRequests(ctx, ctx.user._id)).has(toolId)) {
      throw appError(
        "CONFLICT",
        "You already have a request or loan for this tool.",
      );
    }

    const price = priceLoan(tool, loanDays(startDate, endDate), offerCents);
    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      ownerId: tool.ownerId,
      borrowerId: ctx.user._id,
      startDate,
      endDate,
      status: "pending",
      ...price,
    });
    await enqueueEvent(ctx, loanId, "loan_requested");
    return loanId;
  },
});

export const approve = userMutation({
  args: { loanId: v.id("loans"), pickupNote: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const pickupNote = args.pickupNote?.trim();
    if (pickupNote && pickupNote.length > MAX_NOTE_CHARS) {
      throw appError(
        "INVALID",
        `The note can be up to ${MAX_NOTE_CHARS} characters.`,
      );
    }
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    assertPending(loan);
    const today = utcToday();
    if (loan.endDate < today) {
      throw appError("CONFLICT", "The requested dates have already passed.");
    }
    if (findConflict(await openLoans(ctx, loan.toolId), loan, today)) {
      throw appError("CONFLICT", "The tool is already booked on those dates.");
    }
    await transitionLoan(
      ctx,
      loan._id,
      { status: "approved", pickupNote: pickupNote || undefined },
      "loan_approved",
    );

    // Requests that can no longer be fulfilled get an answer right away.
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_and_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "pending"),
      )
      .collect();
    for (const other of pending.filter((other) => overlaps(other, loan))) {
      await transitionLoan(
        ctx,
        other._id,
        { status: "declined" },
        "loan_declined",
      );
    }
    return null;
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    assertPending(loan);
    await transitionLoan(
      ctx,
      loan._id,
      { status: "declined" },
      "loan_declined",
    );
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
    await transitionLoan(
      ctx,
      loan._id,
      { status: "cancelled" },
      "loan_cancelled",
    );
    return null;
  },
});

/**
 * The borrower says the tool is back. This does not close the loan: the lender
 * has to confirm, or borrowers could switch off their own reminders for good.
 */
export const reportReturn = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "borrower");
    if (loan.status !== "approved" || loan.startDate > addDays(utcToday(), 1)) {
      throw appError(
        "CONFLICT",
        "Only a loan that has started can be returned.",
      );
    }
    if (loan.returnReportedAt !== undefined) {
      throw appError("CONFLICT", "The lender already knows. Please wait.");
    }
    await transitionLoan(
      ctx,
      loan._id,
      {
        status: "approved",
        returnReportedAt: Date.now(),
        returnRejected: undefined,
      },
      "loan_return_reported",
    );
    return null;
  },
});

/** The lender did not get the tool back, so the loan and reminders go on. */
export const rejectReturn = userMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    if (loan.status !== "approved" || loan.returnReportedAt === undefined) {
      throw appError("CONFLICT", "There is no return to answer.");
    }
    await transitionLoan(
      ctx,
      loan._id,
      {
        status: "approved",
        returnReportedAt: undefined,
        returnRejected: true,
      },
      "loan_return_rejected",
    );
    return null;
  },
});

/**
 * Only the lender can confirm a return, whether or not the borrower reported
 * it. This is also the one moment to rate the borrower.
 */
export const markReturned = userMutation({
  args: {
    loanId: v.id("loans"),
    rating: v.optional(v.number()),
    ratingNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loan = await getLoanAs(ctx, args.loanId, "owner");
    if (loan.status !== "approved") {
      throw appError("CONFLICT", "Only an approved loan can be returned.");
    }
    const { rating } = args;
    const ratingNote = args.ratingNote?.trim() || undefined;
    if (rating !== undefined && ![1, 2, 3, 4, 5].includes(rating)) {
      throw appError("INVALID", "Please choose between 1 and 5 stars.");
    }
    if (ratingNote && rating === undefined) {
      throw appError("INVALID", "Please add a star rating to your note.");
    }
    if (ratingNote && ratingNote.length > MAX_NOTE_CHARS) {
      throw appError(
        "INVALID",
        `The note can be up to ${MAX_NOTE_CHARS} characters.`,
      );
    }
    await transitionLoan(
      ctx,
      loan._id,
      {
        status: "returned",
        returnedAt: Date.now(),
        returnReportedAt: undefined,
        returnRejected: undefined,
        ...(rating !== undefined && {
          rating,
          ratingNote,
          ratingReview: "new" as const,
        }),
      },
      "loan_returned",
    );
    return null;
  },
});

async function present(
  ctx: QueryCtx,
  loan: Doc<"loans">,
  viewer: "owner" | "borrower",
) {
  const counterpartId = viewer === "owner" ? loan.borrowerId : loan.ownerId;
  const counterpart = await ctx.db.get("users", counterpartId);
  return {
    _id: loan._id,
    toolName: loan.toolName,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    listedTotalCents: loan.listedTotalCents ?? 0,
    totalCents: loan.totalCents ?? 0,
    pickupNote: loan.pickupNote ?? null,
    returnReported: loan.returnReportedAt !== undefined,
    returnRejected: loan.returnRejected ?? false,
    rating: loan.ratingReview === "removed" ? null : (loan.rating ?? null),
    ratingNote: viewer === "owner" ? (loan.ratingNote ?? null) : null,
    borrowerReputation:
      viewer === "owner" && loan.status === "pending"
        ? await borrowerReputation(ctx, loan.borrowerId, loan._id)
        : null,
    counterpartName: firstName(counterpart?.name),
    activity: await recentActivity(ctx, loan._id),
  };
}

/** "Borrow Requests": loans where the caller is the borrower. */
export const listMine = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(
      loans.map((loan) => present(ctx, loan, "borrower")),
    );
  },
});

/** "Lend Requests": loans of the caller's own tools. */
export const listIncoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => present(ctx, loan, "owner")));
  },
});

/** Drives the counts in the menu, the summary tiles and the floating cards. */
export const notifications = userQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    assertDate(args.today);
    const me = ctx.user._id;
    const waiting = await ctx.db
      .query("loans")
      .withIndex("by_owner_and_status", (q) =>
        q.eq("ownerId", me).eq("status", "pending"),
      )
      .order("desc")
      .take(LIST_LIMIT);
    const updates = await ctx.db
      .query("loans")
      .withIndex("by_borrower_and_unread", (q) =>
        q.eq("borrowerId", me).eq("borrowerUnread", true),
      )
      .order("desc")
      .take(LIST_LIMIT);
    const lent = await ctx.db
      .query("loans")
      .withIndex("by_owner_and_status", (q) =>
        q.eq("ownerId", me).eq("status", "approved"),
      )
      .take(LIST_LIMIT);
    const borrowed = await ctx.db
      .query("loans")
      .withIndex("by_borrower_and_status", (q) =>
        q.eq("borrowerId", me).eq("status", "approved"),
      )
      .take(LIST_LIMIT);
    const started = (loan: Doc<"loans">) => loan.startDate <= args.today;

    return {
      waiting: await Promise.all(
        waiting.map(async (loan) => ({
          _id: loan._id,
          toolName: loan.toolName,
          startDate: loan.startDate,
          endDate: loan.endDate,
          totalCents: loan.totalCents ?? 0,
          borrowerName: firstName(
            (await ctx.db.get("users", loan.borrowerId))?.name,
          ),
          reputation: await borrowerReputation(ctx, loan.borrowerId, loan._id),
        })),
      ),
      /** Returns the caller still has to confirm. */
      returns: await Promise.all(
        lent
          .filter((loan) => loan.returnReportedAt !== undefined)
          .map(async (loan) => ({
            _id: loan._id,
            toolName: loan.toolName,
            borrowerName: firstName(
              (await ctx.db.get("users", loan.borrowerId))?.name,
            ),
          })),
      ),
      updates: updates.map((loan) => ({
        _id: loan._id,
        toolName: loan.toolName,
        status: loan.status,
        returnRejected: loan.returnRejected ?? false,
      })),
      borrowingNow: borrowed.filter(started).length,
      lentOut: lent.filter(started).length,
    };
  },
});

export const markUpdatesSeen = userMutation({
  args: {},
  handler: async (ctx) => {
    const unread = await ctx.db
      .query("loans")
      .withIndex("by_borrower_and_unread", (q) =>
        q.eq("borrowerId", ctx.user._id).eq("borrowerUnread", true),
      )
      .take(LIST_LIMIT);
    for (const loan of unread) {
      await ctx.db.patch("loans", loan._id, { borrowerUnread: false });
    }
    return null;
  },
});
