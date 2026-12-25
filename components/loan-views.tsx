"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { LoanStatus } from "@/convex/validators";
import { useToday } from "@/lib/time";
import { useSubmit } from "@/lib/use-submit";
import { LoanList, LoanRow } from "./loan-row";
import { Button, EmptyState, ErrorNote, Loading, PageHeader } from "./ui";

type ActionableLoan = {
  _id: Id<"loans">;
  status: LoanStatus;
  startDate: string;
};

export function RequestsView() {
  const loans = useQuery(api.loans.listMine);
  return (
    <>
      <PageHeader title="My requests" />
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
      <PageHeader title="Incoming requests" />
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
  const { submit, pending, error } = useSubmit();
  const cancellable =
    loan.status === "pending" ||
    (loan.status === "approved" && loan.startDate > today);
  if (!cancellable) return null;
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => submit(() => cancel({ loanId: loan._id }))}
      >
        Cancel request
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function LenderActions({ loan }: { loan: ActionableLoan }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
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
            <Button
              disabled={pending}
              onClick={() => submit(() => approve(args))}
            >
              Approve
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => submit(() => markReturned(args))}
          >
            Mark as returned
          </Button>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
