"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { eventLabel } from "@/lib/labels";
import { timeAgo, useNow } from "@/lib/time";
import { useSubmit } from "@/lib/use-submit";
import { LoanList, LoanRow } from "./loan-row";
import { Stars } from "./stars";
import {
  Badge,
  Button,
  EmptyState,
  ErrorNote,
  Loading,
  PageHeader,
} from "./ui";

const REMINDER_RUN_MAX_AGE = 26 * 60 * 60 * 1000;

/** Hiding this page is cosmetic; every query on it checks the admin role. */
export function AdminView() {
  const me = useQuery(api.users.me);
  if (!me) return <Loading />;
  if (me.role !== "admin") {
    return (
      <EmptyState title="Admins only">
        Your account doesn’t have access to this page.
      </EmptyState>
    );
  }
  return (
    <>
      <PageHeader title="Admin" />
      <div className="space-y-10">
        <Automations />
        <Ratings />
        <Members />
        <AllLoans />
      </div>
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type Health = FunctionReturnType<typeof api.admin.automationHealth>;

function Automations() {
  const health = useQuery(api.admin.automationHealth);
  const now = useNow();
  if (!health) return <Loading />;
  const { lastReminderRunAt, failedEvents, workflowErrors } = health;
  const late =
    lastReminderRunAt === null ||
    now - lastReminderRunAt > REMINDER_RUN_MAX_AGE;
  return (
    <Section title="Automations">
      <div className="space-y-4 rounded-xl border border-line bg-surface p-5 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <Badge tone={late ? "red" : "green"}>
            {late ? "Needs attention" : "On schedule"}
          </Badge>
          {lastReminderRunAt === null
            ? "The daily reminder workflow has never run."
            : `The daily reminder workflow last ran ${timeAgo(lastReminderRunAt, now)}.`}
        </p>
        {failedEvents.length === 0 && workflowErrors.length === 0 ? (
          <p className="text-muted">No failed notifications or workflow runs.</p>
        ) : (
          <ul className="divide-y divide-line">
            {failedEvents.map((event) => (
              <FailedEvent key={event._id} event={event} now={now} />
            ))}
            {workflowErrors.map((error) => (
              <li key={error._id} className="py-3">
                <p className="font-medium">
                  {error.workflowName} failed {timeAgo(error.at, now)}
                </p>
                <p className="text-muted wrap-anywhere">
                  {error.message} (step: {error.nodeName})
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function FailedEvent({
  event,
  now,
}: {
  event: Health["failedEvents"][number];
  now: number;
}) {
  const retry = useMutation(api.admin.retryEvent);
  const { submit, pending, error } = useSubmit();
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          {eventLabel(event.type)} for {event.toolName} failed{" "}
          {timeAgo(event.at, now)}
        </p>
        <p className="text-muted wrap-anywhere">{event.lastError}</p>
        <ErrorNote>{error}</ErrorNote>
      </div>
      {event.type !== "overdue_reminder" && (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => submit(() => retry({ eventId: event._id }))}
        >
          Try again
        </Button>
      )}
    </li>
  );
}

type Rating = FunctionReturnType<typeof api.admin.listRatings>[number];

const REVIEW_BADGES = {
  new: { tone: "amber", label: "To review" },
  kept: { tone: "green", label: "Kept" },
  removed: { tone: "gray", label: "Removed" },
} as const;

function Ratings() {
  const ratings = useQuery(api.admin.listRatings);
  if (!ratings) return <Loading />;
  return (
    <Section title="Borrower ratings">
      {ratings.length === 0 ? (
        <EmptyState title="No ratings yet">
          Lenders can rate a borrower when a tool comes back.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {ratings.map((rating) => (
            <RatingRow key={rating._id} rating={rating} />
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-muted">
        A removed rating no longer counts toward the borrower’s average.
      </p>
    </Section>
  );
}

function RatingRow({ rating }: { rating: Rating }) {
  const review = useMutation(api.admin.reviewRating);
  const { submit, pending, error } = useSubmit();
  const now = useNow();
  const badge = REVIEW_BADGES[rating.review];
  const decide = (decision: "kept" | "removed") =>
    submit(() => review({ loanId: rating._id, decision }));
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Stars rating={rating.rating} />
          <span className="font-medium">{rating.borrowerName}</span>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>
        <p className="text-muted">
          From {rating.ownerName} for {rating.toolName},{" "}
          {timeAgo(rating.returnedAt, now)}
        </p>
        {rating.note && (
          <p className="wrap-anywhere whitespace-pre-line">{rating.note}</p>
        )}
        <ErrorNote>{error}</ErrorNote>
      </div>
      <div className="flex gap-2">
        {rating.review !== "removed" && (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => decide("removed")}
          >
            Remove
          </Button>
        )}
        {rating.review !== "kept" && (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => decide("kept")}
          >
            {rating.review === "removed" ? "Restore" : "Keep"}
          </Button>
        )}
      </div>
    </li>
  );
}

function Members() {
  const members = useQuery(api.admin.listMembers);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { submit, pending, error } = useSubmit();
  if (!members) return <Loading />;
  return (
    <Section title="Members">
      <ErrorNote>{error}</ErrorNote>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {members.map((member) => (
          <li
            key={member._id}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{member.name}</span>
              <span className="text-muted">{member.maskedEmail}</span>
              {member.role === "admin" && <Badge tone="gray">Admin</Badge>}
              {member.trustedLender && (
                <Badge tone="green">Trusted Lender</Badge>
              )}
            </div>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                submit(() =>
                  setTrusted({
                    userId: member._id,
                    trusted: !member.trustedLender,
                  }),
                )
              }
            >
              {member.trustedLender ? "Remove trusted" : "Mark as trusted"}
              <span className="sr-only"> for {member.name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AllLoans() {
  const loans = useQuery(api.admin.listLoans);
  if (!loans) return <Loading />;
  return (
    <Section title="All loans">
      {loans.length === 0 ? (
        <EmptyState title="No loans yet">
          They appear here once someone sends a request.
        </EmptyState>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <LoanRow
              key={loan._id}
              loan={loan}
              people={`${loan.ownerName} to ${loan.borrowerName}`}
            />
          ))}
        </LoanList>
      )}
      <p className="mt-3 text-sm text-muted">
        To remove a listing, use the Remove button in All tools.
      </p>
    </Section>
  );
}
