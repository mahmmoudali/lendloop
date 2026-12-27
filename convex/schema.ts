import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  categoryValidator,
  conditionValidator,
  eventStatusValidator,
  eventTypeValidator,
  loanStatusValidator,
  ratingReviewValidator,
  roleValidator,
} from "./validators";

export default defineSchema({
  users: defineTable({
    /** `issuer|subject` from the verified Clerk JWT. */
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    role: roleValidator,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    /** US cents. Absent on older listings, which count as free. */
    dailyPriceCents: v.optional(v.number()),
    /**
     * Lowest daily price the owner accepts. Absent means no offers. Private
     * to the owner: never return it to anyone else.
     */
    minDailyPriceCents: v.optional(v.number()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  /** One row covers the whole life of a borrow: request, decision, return. */
  loans: defineTable({
    toolId: v.id("tools"),
    /** Snapshot, so history still reads well after a listing is removed. */
    toolName: v.string(),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    /** Inclusive calendar dates, YYYY-MM-DD, so they sort as strings. */
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    returnedAt: v.optional(v.number()),
    /** The borrower says it is back; the lender has not confirmed yet. */
    returnReportedAt: v.optional(v.number()),
    /** The lender answered "not received" to the latest report. */
    returnRejected: v.optional(v.boolean()),
    /** 1 to 5, from the lender about the borrower. */
    rating: v.optional(v.number()),
    /** Only for the lender and admins, never shown to the borrower. */
    ratingNote: v.optional(v.string()),
    ratingReview: v.optional(ratingReviewValidator),
    /** Prices are fixed when requested, so later edits don't change a deal. */
    listedTotalCents: v.optional(v.number()),
    totalCents: v.optional(v.number()),
    /** From lender to borrower. Nobody else may read it, admins included. */
    pickupNote: v.optional(v.string()),
    /** The status changed and the borrower has not looked yet. */
    borrowerUnread: v.optional(v.boolean()),
  })
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_owner_and_status", ["ownerId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_borrower_and_status", ["borrowerId", "status"])
    .index("by_rating_review", ["ratingReview"])
    .index("by_borrower_and_unread", ["borrowerId", "borrowerUnread"])
    .index("by_status_and_end", ["status", "endDate"]),

  /**
   * Outbox and activity log in one. A row is written in the same transaction
   * as the change it describes, so a notification can never be lost between
   * "loan saved" and "n8n called". Holds no personal data: the recipient is
   * looked up at send time.
   */
  automationEvents: defineTable({
    loanId: v.id("loans"),
    type: eventTypeValidator,
    status: eventStatusValidator,
    /** Uniqueness key. One reminder per loan per day; one row per transition. */
    dedupeKey: v.string(),
    failedAttempts: v.number(),
    /** n8n execution that holds the lease while status is "processing". */
    claimedBy: v.optional(v.string()),
    /** Last status change. A lease is `updatedAt` plus LEASE_MS. */
    updatedAt: v.number(),
    sentAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_dedupe_key", ["dedupeKey"])
    .index("by_loan", ["loanId"])
    .index("by_status_and_updated", ["status", "updatedAt"]),

  /** Failed n8n executions, reported by the n8n error workflow. */
  workflowErrors: defineTable({
    executionId: v.string(),
    workflowName: v.string(),
    nodeName: v.string(),
    message: v.string(),
  }).index("by_execution", ["executionId"]),

  /** Last time a scheduled workflow checked in, to notice when one stops. */
  heartbeats: defineTable({
    name: v.string(),
    lastSeenAt: v.number(),
  }).index("by_name", ["name"]),
});
