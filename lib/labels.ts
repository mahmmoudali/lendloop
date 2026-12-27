import type {
  Category,
  Condition,
  EventStatus,
  EventType,
  LoanStatus,
} from "@/convex/validators";

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  well_used: "Well used",
};

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  pending: "Waiting for reply",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

const EVENT_LABELS: Record<EventType, string> = {
  loan_requested: "Request notification",
  loan_approved: "Approval notification",
  loan_declined: "Decline notification",
  loan_cancelled: "Cancellation notification",
  loan_return_reported: "Return notice",
  loan_return_rejected: "Missing tool notice",
  loan_returned: "Return confirmation",
  overdue_reminder: "Reminder",
};

export function eventLabel(type: EventType) {
  return EVENT_LABELS[type];
}

export function describeEvent(type: EventType, status: EventStatus) {
  const label = EVENT_LABELS[type];
  switch (status) {
    case "sent":
      return `${label} sent`;
    case "failed":
      return `${label} failed`;
    case "skipped":
      return `${label} no longer needed`;
    default:
      return `${label} queued`;
  }
}

/** Typed entries, for building selects and filters. */
export function options<K extends string>(labels: Record<K, string>) {
  return Object.entries(labels) as [K, string][];
}
