import type { Category, Condition } from "@/convex/validators";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";
import { formatDay, formatRange } from "@/lib/time";
import { Badge } from "./ui";

type Tool = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  status: "available" | "on_loan";
  booked: { startDate: string; endDate: string }[];
};

function bookingNote({ status, booked }: Tool, today: string) {
  const [next] = booked;
  if (!next) return null;
  if (status === "available") {
    return `Booked ${formatRange(next.startDate, next.endDate)}`;
  }
  return next.endDate < today
    ? `Was due back ${formatDay(next.endDate)}`
    : `Due back ${formatDay(next.endDate)}`;
}

export function ToolCard({
  tool,
  today,
  byline,
  actions,
}: {
  tool: Tool;
  today: string;
  byline?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const note = bookingNote(tool, today);
  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-lg leading-snug font-semibold wrap-anywhere">
          {tool.name}
        </h2>
        <Badge tone={tool.status === "available" ? "green" : "amber"}>
          {tool.status === "available" ? "Available" : "On loan"}
        </Badge>
      </div>
      <p className="mt-1 text-sm text-muted">
        {CATEGORY_LABELS[tool.category]}, {CONDITION_LABELS[tool.condition]}
      </p>
      <p className="mt-3 text-sm wrap-anywhere">{tool.description}</p>
      <div className="mt-auto pt-4">
        {note && <p className="mb-2 text-sm text-muted">{note}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {byline}
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
      </div>
    </li>
  );
}

export function ToolGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-4 sm:grid-cols-2">{children}</ul>;
}
