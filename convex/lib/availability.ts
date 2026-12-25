import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Range = { startDate: string; endDate: string };

/** Approved loans that have not been returned yet, soonest first. */
export async function openLoans(
  ctx: QueryCtx | MutationCtx,
  toolId: Id<"tools">,
) {
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool_and_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
  return loans.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function overlaps(a: Range, b: Range) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** An overdue tool is still out, so it blocks every later date too. */
export function findConflict(
  open: Doc<"loans">[],
  range: Range,
  today: string,
) {
  return open.find((loan) =>
    loan.endDate < today
      ? range.endDate >= loan.startDate
      : overlaps(loan, range),
  );
}

export function describeAvailability(open: Doc<"loans">[], today: string) {
  const current = open.find((loan) => loan.startDate <= today);
  return {
    status: current ? ("on_loan" as const) : ("available" as const),
    /** Dates only. Who has the tool is between lender and borrower. */
    booked: open.map(({ startDate, endDate }) => ({ startDate, endDate })),
  };
}
