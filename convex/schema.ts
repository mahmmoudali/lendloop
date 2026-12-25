import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  categoryValidator,
  conditionValidator,
  eventStatusValidator,
  eventTypeValidator,
  loanStatusValidator,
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
  })
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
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
