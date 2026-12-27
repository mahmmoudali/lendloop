"use client";

import type { EventStatus, EventType, LoanStatus } from "@/convex/validators";
import { describeEvent, LOAN_STATUS_LABELS } from "@/lib/labels";
import { addDays } from "@/convex/lib/dates";
import { formatCents, formatPrice } from "@/lib/money";
import { formatRange, timeAgo, useNow, useToday } from "@/lib/time";
import { type BorrowerReputation, Reputation, Stars } from "./stars";
import { Badge } from "./ui";

type Loan = {
  toolName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  listedTotalCents: number;
  totalCents: number;
  pickupNote?: string | null;
  returnReported: boolean;
  returnRejected?: boolean;
  rating?: number | null;
  ratingNote?: string | null;
  borrowerReputation?: BorrowerReputation | null;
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
        {loan.borrowerReputation && (
          <Reputation reputation={loan.borrowerReputation} />
        )}
        <p className="text-sm">
          <span className="font-medium">{formatPrice(loan.totalCents)}</span>
          {loan.totalCents < loan.listedTotalCents && (
            <span className="text-muted">
              {" "}
              offered, listed at {formatCents(loan.listedTotalCents)}
            </span>
          )}
        </p>
        {loan.pickupNote && (
          <p className="rounded-lg bg-tile px-3 py-2 text-sm wrap-anywhere whitespace-pre-line">
            <span className="font-medium">Pickup:</span> {loan.pickupNote}
          </p>
        )}
        {loan.returnRejected && (
          <p className="text-sm text-brick">
            The lender has not received it yet.
          </p>
        )}
        {loan.rating != null && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Borrower rating</span>
            <Stars rating={loan.rating} />
          </p>
        )}
        {loan.ratingNote && (
          <p className="text-sm wrap-anywhere whitespace-pre-line">
            <span className="font-medium">Private note:</span> {loan.ratingNote}
          </p>
        )}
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
  if (loan.returnReported) return <Badge tone="brand">Return reported</Badge>;
  if (loan.status === "approved" && loan.endDate < today) {
    return <Badge tone="red">Overdue</Badge>;
  }
  if (loan.status === "approved" && loan.startDate <= today) {
    if (loan.endDate === today) return <Badge tone="amber">Due today</Badge>;
    if (loan.endDate === addDays(today, 1)) {
      return <Badge tone="amber">Due tomorrow</Badge>;
    }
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
