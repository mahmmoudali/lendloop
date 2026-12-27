import { v } from "convex/values";
import { internal } from "./_generated/api";
import { REMINDER_WORKFLOW } from "./automation";
import { appError } from "./lib/errors";
import { adminMutation, adminQuery } from "./lib/functions";
import { firstName, maskEmail } from "./lib/names";
import { recentActivity } from "./outbox";

export const listLoans = adminQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(
      loans.map(async (loan) => {
        const owner = await ctx.db.get("users", loan.ownerId);
        const borrower = await ctx.db.get("users", loan.borrowerId);
        return {
          _id: loan._id,
          toolName: loan.toolName,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          returnReported: loan.returnReportedAt !== undefined,
          listedTotalCents: loan.listedTotalCents ?? 0,
          totalCents: loan.totalCents ?? 0,
          ownerName: firstName(owner?.name),
          borrowerName: firstName(borrower?.name),
          activity: await recentActivity(ctx, loan._id),
        };
      }),
    );
  },
});

/** Ratings nobody has checked yet, then the most recent decisions. */
export const listRatings = adminQuery({
  args: {},
  handler: async (ctx) => {
    const byReview = (review: "new" | "kept" | "removed", limit: number) =>
      ctx.db
        .query("loans")
        .withIndex("by_rating_review", (q) => q.eq("ratingReview", review))
        .order("desc")
        .take(limit);
    const loans = [
      ...(await byReview("new", 50)),
      ...(await byReview("removed", 20)),
      ...(await byReview("kept", 20)),
    ];
    return await Promise.all(
      loans.map(async (loan) => {
        const owner = await ctx.db.get("users", loan.ownerId);
        const borrower = await ctx.db.get("users", loan.borrowerId);
        return {
          _id: loan._id,
          toolName: loan.toolName,
          ownerName: firstName(owner?.name),
          borrowerName: firstName(borrower?.name),
          rating: loan.rating ?? 0,
          note: loan.ratingNote ?? null,
          review: loan.ratingReview ?? "new",
          returnedAt: loan.returnedAt ?? loan._creationTime,
        };
      }),
    );
  },
});

/** A removed rating no longer counts, but stays on record. */
export const reviewRating = adminMutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("kept"), v.literal("removed")),
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get("loans", args.loanId);
    if (loan?.rating === undefined) {
      throw appError("NOT_FOUND", "That rating no longer exists.");
    }
    await ctx.db.patch("loans", loan._id, { ratingReview: args.decision });
    return null;
  },
});

export const listMembers = adminQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").order("desc").take(200);
    return users.map((user) => ({
      _id: user._id,
      name: user.name,
      maskedEmail: maskEmail(user.email),
      role: user.role,
      trustedLender: user.trustedLender,
    }));
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, args) => {
    const user = await ctx.db.get("users", args.userId);
    if (!user) throw appError("NOT_FOUND", "That member no longer exists.");
    await ctx.db.patch("users", user._id, { trustedLender: args.trusted });
    return null;
  },
});

/** Everything that went wrong in the automations, in one place. */
export const automationHealth = adminQuery({
  args: {},
  handler: async (ctx) => {
    const failed = await ctx.db
      .query("automationEvents")
      .withIndex("by_status_and_updated", (q) => q.eq("status", "failed"))
      .order("desc")
      .take(20);
    const errors = await ctx.db.query("workflowErrors").order("desc").take(10);
    const heartbeat = await ctx.db
      .query("heartbeats")
      .withIndex("by_name", (q) => q.eq("name", REMINDER_WORKFLOW))
      .unique();
    return {
      lastReminderRunAt: heartbeat?.lastSeenAt ?? null,
      failedEvents: await Promise.all(
        failed.map(async (event) => ({
          _id: event._id,
          type: event.type,
          toolName:
            (await ctx.db.get("loans", event.loanId))?.toolName ?? "Unknown",
          failedAttempts: event.failedAttempts,
          lastError: event.lastError ?? null,
          at: event.updatedAt,
        })),
      ),
      workflowErrors: errors.map((error) => ({
        _id: error._id,
        workflowName: error.workflowName,
        nodeName: error.nodeName,
        message: error.message,
        at: error._creationTime,
      })),
    };
  },
});

export const retryEvent = adminMutation({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, args) => {
    const event = await ctx.db.get("automationEvents", args.eventId);
    if (event?.status !== "failed") {
      throw appError("CONFLICT", "Only failed notifications can be retried.");
    }
    if (event.type === "overdue_reminder") {
      throw appError(
        "INVALID",
        "Reminders are retried by the reminder workflow. Run it again in n8n.",
      );
    }
    await ctx.db.patch("automationEvents", event._id, {
      status: "queued",
      failedAttempts: 0,
      updatedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.outbox.dispatch, args);
    return null;
  },
});
