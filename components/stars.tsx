"use client";

import { Star } from "lucide-react";
import { useId } from "react";

const VALUES = [1, 2, 3, 4, 5];

function StarIcon({
  filled,
  className,
}: {
  filled: boolean;
  className: string;
}) {
  return (
    <Star
      aria-hidden
      className={`${className} ${filled ? "fill-star text-star" : "text-muted/50"}`}
    />
  );
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className="inline-flex"
    >
      {VALUES.map((value) => (
        <StarIcon key={value} filled={value <= rating} className="size-4" />
      ))}
    </span>
  );
}

/** Radio buttons underneath, so arrow keys and screen readers work. */
export function StarInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-medium">{label}</legend>
      <div className="mt-1.5 flex items-center">
        {VALUES.map((star) => (
          <label
            key={star}
            className="cursor-pointer rounded-lg p-1.5 has-focus-visible:outline-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === star}
              onChange={() => onChange(star)}
            />
            <span className="sr-only">
              {star} {star === 1 ? "star" : "stars"}
            </span>
            <StarIcon
              filled={value !== null && star <= value}
              className="size-7"
            />
          </label>
        ))}
        {value !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="ml-2 cursor-pointer text-sm text-muted underline hover:text-ink"
          >
            Clear
          </button>
        )}
      </div>
    </fieldset>
  );
}

export type BorrowerReputation = {
  earlierRequests: number;
  ratingCount: number;
  averageRating: number | null;
};

/** Helps a lender decide: the average rating and how often they asked before. */
export function Reputation({ reputation }: { reputation: BorrowerReputation }) {
  const { averageRating, ratingCount, earlierRequests } = reputation;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
      <StarIcon filled={averageRating !== null} className="size-4" />
      {averageRating === null ? (
        <span>No ratings yet</span>
      ) : (
        <span>
          <span className="font-medium">{averageRating.toFixed(1)}</span> from{" "}
          {ratingCount} {ratingCount === 1 ? "rating" : "ratings"}
        </span>
      )}
      <span className="text-muted">
        ·{" "}
        {earlierRequests === 0
          ? "first request"
          : `${earlierRequests} earlier ${earlierRequests === 1 ? "request" : "requests"}`}
      </span>
    </p>
  );
}
