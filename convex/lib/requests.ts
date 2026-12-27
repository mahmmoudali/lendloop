import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/** The tools someone has asked for or is borrowing, with the request status. */
export async function openRequests(
  ctx: QueryCtx | MutationCtx,
  borrowerId: Id<"users">,
) {
  const open = new Map<Id<"tools">, "pending" | "approved">();
  for (const status of ["pending", "approved"] as const) {
    const loans = ctx.db
      .query("loans")
      .withIndex("by_borrower_and_status", (q) =>
        q.eq("borrowerId", borrowerId).eq("status", status),
      );
    for await (const loan of loans) open.set(loan.toolId, status);
  }
  return open;
}
