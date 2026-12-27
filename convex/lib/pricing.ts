import { daysBetween } from "./dates";
import { appError } from "./errors";

/** All money is in whole US cents, so there is no rounding to get wrong. */
export const MAX_DAILY_PRICE_CENTS = 100_000;

/** Both the first and the last day count. */
export function loanDays(startDate: string, endDate: string) {
  return daysBetween(startDate, endDate) + 1;
}

function isPrice(cents: number) {
  return (
    Number.isInteger(cents) && cents >= 0 && cents <= MAX_DAILY_PRICE_CENTS
  );
}

export function assertPrices(daily: number, minimum: number | undefined) {
  if (!isPrice(daily) || (minimum !== undefined && !isPrice(minimum))) {
    throw appError("INVALID", "Prices must be between $0 and $1,000 a day.");
  }
  if (minimum !== undefined && minimum > daily) {
    throw appError(
      "INVALID",
      "The lowest price can't be higher than the daily price.",
    );
  }
}

/**
 * Works out what a loan costs. The total is always computed here; the only
 * number taken from the client is the offer, and it is checked.
 */
export function priceLoan(
  tool: { dailyPriceCents?: number; minDailyPriceCents?: number },
  days: number,
  offerCents: number | undefined,
) {
  const listedTotalCents = (tool.dailyPriceCents ?? 0) * days;
  if (offerCents === undefined || offerCents === listedTotalCents) {
    return { listedTotalCents, totalCents: listedTotalCents };
  }
  if (tool.minDailyPriceCents === undefined) {
    throw appError("INVALID", "This lender doesn't take offers.");
  }
  if (!Number.isInteger(offerCents) || offerCents < 0) {
    throw appError("INVALID", "Please enter a valid offer.");
  }
  if (offerCents > listedTotalCents) {
    throw appError("INVALID", "Your offer is higher than the listed price.");
  }
  if (offerCents < tool.minDailyPriceCents * days) {
    // Never say what the lender would accept.
    throw appError(
      "INVALID",
      "That offer is too low for this lender. Try a higher one.",
    );
  }
  return { listedTotalCents, totalCents: offerCents };
}
