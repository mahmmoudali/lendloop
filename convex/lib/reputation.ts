import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

const HISTORY_LIMIT = 200;

/**
 * What a lender may know about someone asking to borrow: how often they asked
 * before and their average rating. Numbers only, no notes and no tool names.
 * Ratings removed by an admin do not count.
 */
export async function borrowerReputation(
  ctx: QueryCtx,
  borrowerId: Id<"users">,
  currentLoanId: Id<"loans">,
) {
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_borrower", (q) => q.eq("borrowerId", borrowerId))
    .order("desc")
    .take(HISTORY_LIMIT);
  const earlier = loans.filter((loan) => loan._id !== currentLoanId);
  const ratings = earlier.flatMap((loan) =>
    loan.rating !== undefined && loan.ratingReview !== "removed"
      ? [loan.rating]
      : [],
  );
  const sum = ratings.reduce((total, rating) => total + rating, 0);
  return {
    earlierRequests: earlier.length,
    ratingCount: ratings.length,
    averageRating: ratings.length ? sum / ratings.length : null,
  };
}
