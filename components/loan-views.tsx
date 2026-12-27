"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { LoanStatus } from "@/convex/validators";
import { useToday } from "@/lib/time";
import { useNotifications } from "@/lib/use-notifications";
import { useSubmit } from "@/lib/use-submit";
import { LoanList, LoanRow } from "./loan-row";
import { StarInput } from "./stars";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  inputClass,
  Loading,
  PageHeader,
} from "./ui";

type ActionableLoan = {
  _id: Id<"loans">;
  status: LoanStatus;
  startDate: string;
  toolName: string;
  counterpartName: string;
  returnReported: boolean;
};

export function RequestsView() {
  const loans = useQuery(api.loans.listMine);
  const unread = useNotifications()?.updates.length ?? 0;
  const markSeen = useMutation(api.loans.markUpdatesSeen);

  // Being on this page is what "seen" means, also for news that arrives now.
  // If the call fails, the count simply stays until the next visit.
  useEffect(() => {
    if (unread > 0) markSeen().catch(() => {});
  }, [unread, markSeen]);

  return (
    <>
      <PageHeader title="Borrow Requests" />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState title="No requests yet">
          Find something on the board and ask to borrow it.
        </EmptyState>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <LoanRow
              key={loan._id}
              loan={loan}
              people={`from ${loan.counterpartName}`}
              actions={<BorrowerActions loan={loan} />}
            />
          ))}
        </LoanList>
      )}
    </>
  );
}

export function IncomingView() {
  const loans = useQuery(api.loans.listIncoming);
  return (
    <>
      <PageHeader title="Lend Requests" />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState title="Nobody has asked yet">
          Requests for your tools show up here, and you get an email.
        </EmptyState>
      ) : (
        <LoanList>
          {loans.map((loan) => (
            <LoanRow
              key={loan._id}
              loan={loan}
              people={`for ${loan.counterpartName}`}
              actions={<LenderActions loan={loan} />}
            />
          ))}
        </LoanList>
      )}
    </>
  );
}

function BorrowerActions({ loan }: { loan: ActionableLoan }) {
  const today = useToday();
  const cancel = useMutation(api.loans.cancel);
  const reportReturn = useMutation(api.loans.reportReturn);
  const { submit, pending, error } = useSubmit();
  const args = { loanId: loan._id };

  if (loan.returnReported) {
    return (
      <p className="text-sm text-muted">
        Waiting for {loan.counterpartName} to confirm
      </p>
    );
  }
  const started = loan.status === "approved" && loan.startDate <= today;
  if (!started && loan.status !== "pending" && loan.status !== "approved") {
    return null;
  }
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          submit(() => (started ? reportReturn(args) : cancel(args)))
        }
      >
        {started ? "I returned it" : "Cancel request"}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function LenderActions({ loan }: { loan: ActionableLoan }) {
  const [dialog, setDialog] = useState<"approve" | "return" | null>(null);
  const decline = useMutation(api.loans.decline);
  const rejectReturn = useMutation(api.loans.rejectReturn);
  const { submit, pending, error } = useSubmit();
  const args = { loanId: loan._id };
  if (loan.status !== "pending" && loan.status !== "approved") return null;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {loan.status === "pending" ? (
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => submit(() => decline(args))}
            >
              Decline
            </Button>
            <Button disabled={pending} onClick={() => setDialog("approve")}>
              Approve
            </Button>
          </>
        ) : (
          <>
            {loan.returnReported && (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => submit(() => rejectReturn(args))}
              >
                Not received
              </Button>
            )}
            <Button
              variant={loan.returnReported ? "primary" : "secondary"}
              disabled={pending}
              onClick={() => setDialog("return")}
            >
              {loan.returnReported ? "Confirm return" : "Mark as returned"}
            </Button>
          </>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {dialog === "approve" && (
        <ApproveDialog loan={loan} onClose={() => setDialog(null)} />
      )}
      {dialog === "return" && (
        <ReturnDialog loan={loan} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function ApproveDialog({
  loan,
  onClose,
}: {
  loan: ActionableLoan;
  onClose: () => void;
}) {
  const approve = useMutation(api.loans.approve);
  const { submit, pending, error } = useSubmit();
  const [pickupNote, setPickupNote] = useState("");
  return (
    <Dialog title={`Approve ${loan.toolName}?`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await submit(() =>
            approve({ loanId: loan._id, pickupNote }),
          );
          if (done) onClose();
        }}
      >
        <Field label="Pickup details (optional)">
          {(id) => (
            <textarea
              id={id}
              rows={3}
              maxLength={300}
              placeholder="Where and when to collect it"
              value={pickupNote}
              onChange={(event) => setPickupNote(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <p className="text-sm text-muted">
          Only the borrower sees this. It is not included in the email.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            Approve request
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ReturnDialog({
  loan,
  onClose,
}: {
  loan: ActionableLoan;
  onClose: () => void;
}) {
  const markReturned = useMutation(api.loans.markReturned);
  const { submit, pending, error } = useSubmit();
  const [rating, setRating] = useState<number | null>(null);
  const [ratingNote, setRatingNote] = useState("");
  return (
    <Dialog title={`Is your ${loan.toolName} back?`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await submit(() =>
            markReturned({
              loanId: loan._id,
              rating: rating ?? undefined,
              ratingNote,
            }),
          );
          if (done) onClose();
        }}
      >
        <StarInput
          label={`Rate ${loan.counterpartName} (optional)`}
          value={rating}
          onChange={setRating}
        />
        <Field label="Note (optional)">
          {(id) => (
            <textarea
              id={id}
              rows={3}
              maxLength={300}
              placeholder="Was it on time and in good condition?"
              value={ratingNote}
              onChange={(event) => setRatingNote(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <p className="text-sm text-muted">
          {loan.counterpartName} sees the stars but not the note. Admins can see
          both.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            Confirm return
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
