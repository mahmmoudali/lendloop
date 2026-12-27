"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/validators";
import { CATEGORY_LABELS, options } from "@/lib/labels";
import { useToday } from "@/lib/time";
import { useNotifications } from "@/lib/use-notifications";
import { RemoveToolButton } from "./remove-tool-button";
import { type BoardTool, RequestDialog } from "./request-dialog";
import { ToolCard } from "./tool-card";
import { LayoutToggle, ToolCollection } from "./tool-collection";
import {
  Badge,
  Button,
  EmptyState,
  inputClass,
  Loading,
  PageHeader,
} from "./ui";

export function BrowseView() {
  const today = useToday();
  const [category, setCategory] = useState<Category | "">("");
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [requesting, setRequesting] = useState<BoardTool | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const me = useQuery(api.users.me);
  const tools = useQuery(api.tools.list, {
    today,
    ...(category && { category }),
  });

  const term = search.trim().toLowerCase();
  const visible = tools?.filter(
    (tool) =>
      (!availableOnly || tool.status === "available") &&
      `${tool.name} ${tool.description}`.toLowerCase().includes(term),
  );

  return (
    <>
      <PageHeader title="All tools">
        <LayoutToggle />
      </PageHeader>
      <Summary />

      <div className="mb-6 grid items-center gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <input
          type="search"
          aria-label="Search tools"
          placeholder="Search tools"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={inputClass}
        />
        <select
          aria-label="Category"
          value={category}
          onChange={(event) => setCategory(event.target.value as Category | "")}
          className={inputClass}
        >
          <option value="">All categories</option>
          {options(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(event) => setAvailableOnly(event.target.checked)}
            className="size-4 accent-brand"
          />
          Available now
        </label>
      </div>

      <div role="status">
        {requested && (
          <p className="mb-4 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-dark">
            Request sent for {requested}. You can follow it in Borrow Requests.
          </p>
        )}
      </div>

      {visible === undefined ? (
        <Loading />
      ) : visible.length === 0 ? (
        <EmptyState title="No tools found">
          {category || term || availableOnly
            ? "Try a different search or filter."
            : "Your neighbors haven’t listed anything yet. Your own tools are in My listings."}
        </EmptyState>
      ) : (
        <ToolCollection
          key={`${category}|${availableOnly}|${term}`}
          tools={visible}
        >
          {(tool) => (
            <ToolCard
              key={tool._id}
              tool={tool}
              today={today}
              byline={
                <p className="flex items-center gap-2 text-sm text-muted">
                  From {tool.ownerName}
                  {tool.ownerTrusted && (
                    <Badge tone="green">Trusted Lender</Badge>
                  )}
                </p>
              }
              actions={
                <>
                  {me?.role === "admin" && <RemoveToolButton tool={tool} />}
                  {tool.myRequest === "pending" && (
                    <Badge tone="amber">Requested</Badge>
                  )}
                  {tool.myRequest === "approved" && (
                    <Badge tone="brand">Approved for you</Badge>
                  )}
                  {!tool.myRequest && (
                    <Button onClick={() => setRequesting(tool)}>
                      Request<span className="sr-only"> {tool.name}</span>
                    </Button>
                  )}
                </>
              }
            />
          )}
        </ToolCollection>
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

function Summary() {
  const notifications = useNotifications();
  const tiles = [
    [
      "Waiting for your answer",
      notifications &&
        notifications.waiting.length + notifications.returns.length,
    ],
    ["Borrowing now", notifications?.borrowingNow],
    ["Lent out", notifications?.lentOut],
  ] as const;
  return (
    <dl className="mb-6 grid grid-cols-3 gap-3">
      {tiles.map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4"
        >
          <dt className="text-xs text-muted sm:text-sm">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {value ?? "–"}
          </dd>
        </div>
      ))}
    </dl>
  );
}
