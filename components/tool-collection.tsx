"use client";

import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import { useRef, useState } from "react";
import { setLayout, useLayout } from "@/lib/stored-choice";
import { Button } from "./ui";

const PAGE_SIZE = 10;

const LAYOUTS = [
  { value: "grid", label: "Grid view", Icon: LayoutGrid },
  { value: "list", label: "List view", Icon: List },
] as const;

export function LayoutToggle() {
  const layout = useLayout();
  return (
    <div
      role="group"
      aria-label="Layout"
      className="flex rounded-lg border border-line bg-surface p-1"
    >
      {LAYOUTS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={layout === value}
          onClick={() => setLayout(value)}
          className="grid size-8 cursor-pointer place-items-center rounded-md text-muted hover:text-ink aria-pressed:bg-brand aria-pressed:text-white"
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}

/**
 * Shows tools ten at a time, as a grid or a list. Give it a `key` made of the
 * active filters, so a new search starts on the first page.
 */
export function ToolCollection<T>({
  tools,
  children,
}: {
  tools: T[];
  children: (tool: T) => React.ReactNode;
}) {
  const layout = useLayout();
  const top = useRef<HTMLDivElement>(null);
  const [requested, setRequested] = useState(1);
  const pageCount = Math.max(1, Math.ceil(tools.length / PAGE_SIZE));
  // The list is live, so the last page can disappear while someone is on it.
  const page = Math.min(requested, pageCount);
  const start = (page - 1) * PAGE_SIZE;
  const visible = tools.slice(start, start + PAGE_SIZE);

  function goTo(next: number) {
    setRequested(next);
    top.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div ref={top} className="scroll-mt-6">
      <ul
        className={
          layout === "grid"
            ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4"
            : "divide-y divide-line rounded-xl border border-line bg-surface"
        }
      >
        {visible.map(children)}
      </ul>
      {pageCount > 1 && (
        <nav
          aria-label="Pages"
          className="mt-6 flex items-center justify-between gap-3"
        >
          <Button
            variant="secondary"
            disabled={page === 1}
            onClick={() => goTo(page - 1)}
          >
            <ChevronLeft className="mr-1 -ml-1 size-4" aria-hidden />
            Previous
          </Button>
          <p role="status" className="text-center text-sm text-muted">
            {start + 1}–{start + visible.length} of {tools.length}
            <span className="hidden sm:inline">
              , page {page} of {pageCount}
            </span>
          </p>
          <Button
            variant="secondary"
            disabled={page === pageCount}
            onClick={() => goTo(page + 1)}
          >
            Next
            <ChevronRight className="-mr-1 ml-1 size-4" aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
