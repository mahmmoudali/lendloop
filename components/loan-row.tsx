"use client";

import type { EventStatus, EventType, LoanStatus } from "@/convex/validators";
import { describeEvent, LOAN_STATUS_LABELS } from "@/lib/labels";
import { formatRange, timeAgo, useNow, useToday } from "@/lib/time";
import { Badge } from "./ui";

type Loan = {
  toolName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  activity: { _id: string; type: EventType; status: EventStatus; at: number }[];
};

export function LoanRow({
  loan,
  people,
  actions,
}: {
  loan: Loan;
  people: string;
  actions?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold wrap-anywhere">{loan.toolName}</h2>
          <LoanBadge loan={loan} />
        </div>
        <p className="text-sm text-muted">
          {formatRange(loan.startDate, loan.endDate)}, {people}
        </p>
        <Activity events={loan.activity} />
      </div>
      {actions}
    </li>
  );
}

export function LoanList({ children }: { children: React.ReactNode }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {children}
    </ul>
  );
}

function LoanBadge({ loan }: { loan: Loan }) {
  const today = useToday();
  if (loan.status === "approved" && loan.endDate < today) {
    return <Badge tone="red">Overdue</Badge>;
  }
  const tone =
    loan.status === "pending"
      ? "amber"
      : loan.status === "approved"
        ? "green"
        : "gray";
  return <Badge tone={tone}>{LOAN_STATUS_LABELS[loan.status]}</Badge>;
}

/** What the automations did for this loan, newest first. */
function Activity({ events }: { events: Loan["activity"] }) {
  const now = useNow();
  if (events.length === 0) return null;
  return (
    <ul aria-label="Automation activity" className="text-xs text-muted">
      {events.map((event) => (
        <li
          key={event._id}
          className={event.status === "failed" ? "text-brick" : undefined}
        >
          {describeEvent(event.type, event.status)} {timeAgo(event.at, now)}
        </li>
      ))}
    </ul>
  );
}
