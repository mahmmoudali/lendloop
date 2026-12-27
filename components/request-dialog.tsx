"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { loanDays } from "@/convex/lib/pricing";
import { formatCents, toCents, toDollars } from "@/lib/money";
import { formatRange } from "@/lib/time";
import { useSubmit } from "@/lib/use-submit";
import { Button, Dialog, ErrorNote, Field, inputClass } from "./ui";

export type BoardTool = FunctionReturnType<typeof api.tools.list>[number];

export function RequestDialog({
  tool,
  today,
  onClose,
  onRequested,
}: {
  tool: BoardTool;
  today: string;
  onClose: () => void;
  onRequested: () => void;
}) {
  const requestLoan = useMutation(api.loans.request);
  const { submit, pending, error } = useSubmit();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  /** Null means the listed price is fine. */
  const [offer, setOffer] = useState<string | null>(null);

  const validDates = Boolean(startDate && endDate && startDate <= endDate);
  const days = validDates ? loanDays(startDate, endDate) : 0;
  const listedTotal = tool.dailyPriceCents * days;

  return (
    <Dialog title={`Borrow ${tool.name}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await submit(() =>
            requestLoan({
              toolId: tool._id,
              startDate,
              endDate,
              ...(offer !== null && { offerCents: toCents(offer) }),
            }),
          );
          if (done) onRequested();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            {(id) => (
              <input
                id={id}
                type="date"
                required
                min={today}
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  if (endDate < event.target.value) {
                    setEndDate(event.target.value);
                  }
                }}
                className={inputClass}
              />
            )}
          </Field>
          <Field label="Until">
            {(id) => (
              <input
                id={id}
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
        </div>
        {tool.booked.length > 0 && (
          <p className="text-sm">
            Already booked:{" "}
            {tool.booked
              .map((range) => formatRange(range.startDate, range.endDate))
              .join("; ")}
          </p>
        )}

        <div
          aria-live="polite"
          className="flex items-baseline justify-between gap-3 rounded-lg bg-tile px-4 py-3"
        >
          {tool.dailyPriceCents === 0 ? (
            <p className="text-sm">Free to borrow</p>
          ) : (
            <>
              <p className="text-sm text-muted">
                {days} {days === 1 ? "day" : "days"} ×{" "}
                {formatCents(tool.dailyPriceCents)}
              </p>
              <p className="text-lg font-semibold tabular-nums">
                {formatCents(listedTotal)}
              </p>
            </>
          )}
        </div>

        {tool.negotiable && tool.dailyPriceCents > 0 && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={offer !== null}
                onChange={(event) =>
                  setOffer(event.target.checked ? toDollars(listedTotal) : null)
                }
                className="size-4 accent-brand"
              />
              Make a different offer
            </label>
            {offer !== null && (
              <Field label="Your offer for the whole loan ($)">
                {(id) => (
                  <input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    required
                    min="0"
                    step="0.01"
                    max={toDollars(listedTotal)}
                    value={offer}
                    onChange={(event) => setOffer(event.target.value)}
                    className={inputClass}
                  />
                )}
              </Field>
            )}
          </div>
        )}

        <p className="text-sm text-muted">
          {tool.ownerName} will see your first name, these dates and the price.
          {tool.dailyPriceCents > 0 && " You pay in person at pickup."} Loans
          can last up to 30 days.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            {offer === null ? "Send request" : "Send offer"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
