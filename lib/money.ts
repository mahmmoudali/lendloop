const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatCents(cents: number) {
  return usd.format(cents / 100);
}

export function formatPrice(cents: number) {
  return cents === 0 ? "Free" : formatCents(cents);
}

/** Value of a dollar input in whole cents. */
export function toCents(dollars: string) {
  return Math.round(Number(dollars) * 100);
}

/** Cents as the value of a dollar input. */
export function toDollars(cents: number) {
  return (cents / 100).toFixed(2);
}
