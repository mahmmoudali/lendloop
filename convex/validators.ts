import { v, type Infer } from "convex/values";

export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("hand_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("cleaning"),
  v.literal("other"),
);

export const conditionValidator = v.union(
  v.literal("like_new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("well_used"),
);

export const roleValidator = v.union(v.literal("admin"), v.literal("user"));

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const eventTypeValidator = v.union(
  v.literal("loan_requested"),
  v.literal("loan_approved"),
  v.literal("loan_declined"),
  v.literal("loan_cancelled"),
  v.literal("loan_return_reported"),
  v.literal("loan_return_rejected"),
  v.literal("loan_returned"),
  v.literal("overdue_reminder"),
);

/**
 * queued      waiting for n8n to pick it up
 * processing  claimed by one n8n execution, protected by a lease
 * sent        confirmed by n8n (terminal)
 * failed      gave up; visible to admins, who can retry
 * skipped     no longer relevant, e.g. returned before the reminder (terminal)
 */
export const eventStatusValidator = v.union(
  v.literal("queued"),
  v.literal("processing"),
  v.literal("sent"),
  v.literal("failed"),
  v.literal("skipped"),
);

/** Ratings count right away; an admin can keep or remove them afterwards. */
export const ratingReviewValidator = v.union(
  v.literal("new"),
  v.literal("kept"),
  v.literal("removed"),
);

export type Category = Infer<typeof categoryValidator>;
export type Condition = Infer<typeof conditionValidator>;
export type LoanStatus = Infer<typeof loanStatusValidator>;
export type EventType = Infer<typeof eventTypeValidator>;
export type EventStatus = Infer<typeof eventStatusValidator>;
