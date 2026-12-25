"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/validators";
import { CATEGORY_LABELS, options } from "@/lib/labels";
import { formatRange, useToday } from "@/lib/time";
import { useSubmit } from "@/lib/use-submit";
import { RemoveToolButton } from "./remove-tool-button";
import { ToolCard, ToolGrid } from "./tool-card";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorNote,
  Field,
  inputClass,
  Loading,
  PageHeader,
} from "./ui";

type BoardTool = FunctionReturnType<typeof api.tools.list>[number];

export function BrowseView() {
  const today = useToday();
  const [category, setCategory] = useState<Category | "">("");
  const [requesting, setRequesting] = useState<BoardTool | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const me = useQuery(api.users.me);
  const tools = useQuery(api.tools.list, {
    today,
    ...(category && { category }),
  });

  return (
    <>
      <PageHeader title="All tools">
        <label className="flex items-center gap-2 text-sm">
          Category
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as Category | "")
            }
            className={`${inputClass} w-auto`}
          >
            <option value="">All</option>
            {options(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </PageHeader>

      <div role="status">
        {requested && (
          <p className="mb-4 rounded-lg bg-pine-soft px-4 py-3 text-sm text-pine-dark">
            Request sent for {requested}. You can follow it in My requests.
          </p>
        )}
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState title="No tools here yet">
          {category
            ? "Try another category."
            : "List something of yours in My listings."}
        </EmptyState>
      ) : (
        <ToolGrid>
          {tools.map((tool) => (
            <ToolCard
              key={tool._id}
              tool={tool}
              today={today}
              byline={
                <p className="flex items-center gap-2 text-sm text-muted">
                  {tool.isMine ? "Listed by you" : `From ${tool.ownerName}`}
                  {tool.ownerTrusted && (
                    <Badge tone="green">Trusted Lender</Badge>
                  )}
                </p>
              }
              actions={
                <>
                  {me?.role === "admin" && !tool.isMine && (
                    <RemoveToolButton tool={tool} />
                  )}
                  {!tool.isMine && (
                    <Button onClick={() => setRequesting(tool)}>
                      Request<span className="sr-only"> {tool.name}</span>
                    </Button>
                  )}
                </>
              }
            />
          ))}
        </ToolGrid>
      )}

      {requesting && (
        <RequestDialog
          tool={requesting}
          today={today}
          onClose={() => setRequesting(null)}
          onRequested={() => {
            setRequested(requesting.name);
            setRequesting(null);
          }}
        />
      )}
    </>
  );
}

function RequestDialog({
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

  return (
    <Dialog title={`Borrow ${tool.name}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await submit(() =>
            requestLoan({ toolId: tool._id, startDate, endDate }),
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
              .map(({ startDate, endDate }) => formatRange(startDate, endDate))
              .join("; ")}
          </p>
        )}
        <p className="text-sm text-muted">
          {tool.ownerName} will see your first name and these dates. Loans can
          last up to 30 days.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            Send request
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
