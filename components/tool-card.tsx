import {
  Hammer,
  type LucideIcon,
  Package,
  Sprout,
  SprayCan,
  Tent,
  Utensils,
  Zap,
} from "lucide-react";
import type { Category, Condition } from "@/convex/validators";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";
import { formatCents } from "@/lib/money";
import { formatDay, formatRange } from "@/lib/time";
import { useLayout } from "@/lib/stored-choice";
import { Badge, Tile } from "./ui";

/** Every color is dark enough for white text. */
const CATEGORY_STYLES: Record<Category, { Icon: LucideIcon; color: string }> = {
  power_tools: { Icon: Zap, color: "from-indigo-800 to-brand" },
  hand_tools: { Icon: Hammer, color: "from-slate-800 to-slate-600" },
  garden: { Icon: Sprout, color: "from-green-900 to-green-700" },
  kitchen: { Icon: Utensils, color: "from-orange-900 to-orange-700" },
  camping: { Icon: Tent, color: "from-teal-900 to-teal-700" },
  cleaning: { Icon: SprayCan, color: "from-sky-900 to-sky-700" },
  other: { Icon: Package, color: "from-zinc-800 to-zinc-600" },
};

type Tool = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  dailyPriceCents: number;
  negotiable: boolean;
  status: "available" | "on_loan";
  booked: { startDate: string; endDate: string }[];
};

function describeDates({ status, booked }: Tool, today: string) {
  const [next] = booked;
  if (!next) return { label: "Dates", value: "All free" };
  if (status === "available") {
    return {
      label: "Next booking",
      value: formatRange(next.startDate, next.endDate),
    };
  }
  return {
    label: next.endDate < today ? "Was due back" : "Due back",
    value: formatDay(next.endDate),
  };
}

export function ToolCard({
  tool,
  today,
  minDailyPriceCents,
  byline,
  actions,
}: {
  tool: Tool;
  today: string;
  /** Only passed on the owner's own page. */
  minDailyPriceCents?: number | null;
  byline?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const layout = useLayout();
  const { Icon, color } = CATEGORY_STYLES[tool.category];
  const dates = describeDates(tool, today);

  const kind = `${CATEGORY_LABELS[tool.category]}, ${CONDITION_LABELS[tool.condition]}`;
  const availability = (
    <Badge tone={tool.status === "available" ? "green" : "amber"}>
      {tool.status === "available" ? "Available" : "On loan"}
    </Badge>
  );
  const facts = (
    <>
      <Tile label="Price">
        {tool.dailyPriceCents === 0
          ? "Free"
          : `${formatCents(tool.dailyPriceCents)} a day`}
        {tool.negotiable && tool.dailyPriceCents > 0 && (
          <span className="block text-xs font-normal text-muted">
            {minDailyPriceCents == null
              ? "Open to offers"
              : `Offers from ${formatCents(minDailyPriceCents)}`}
          </span>
        )}
      </Tile>
      <Tile label={dates.label}>{dates.value}</Tile>
    </>
  );

  if (layout === "list") {
    return (
      <li className="grid items-center gap-x-5 gap-y-3 p-4 lg:grid-cols-[minmax(0,1fr)_17rem_13.5rem]">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-lg bg-linear-to-r text-white ${color}`}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="font-semibold wrap-anywhere">{tool.name}</h2>
              {availability}
            </div>
            <p className="text-sm text-muted">{kind}</p>
            <p className="mt-1 line-clamp-2 text-sm wrap-anywhere">
              {tool.description}
            </p>
            {byline && <div className="mt-1">{byline}</div>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2">{facts}</dl>
        {actions && (
          <div className="flex items-center justify-end gap-2">
            {actions}
          </div>
        )}
      </li>
    );
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div
        className={`flex items-center justify-between gap-3 bg-linear-to-r px-5 py-4 text-white ${color}`}
      >
        <h2 className="min-w-0 text-lg leading-snug font-semibold wrap-anywhere">
          {tool.name}
        </h2>
        <Icon className="size-6 shrink-0" aria-hidden />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm text-muted">{kind}</p>
          {availability}
        </div>
        <p className="mt-3 text-sm wrap-anywhere">{tool.description}</p>
        <div className="mt-auto pt-4">
          <dl className="grid grid-cols-2 gap-2">{facts}</dl>
          <div className="mt-4 flex min-h-10 flex-wrap items-center justify-between gap-3">
            {byline}
            {actions && (
              <div className="ml-auto flex items-center gap-2">{actions}</div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
