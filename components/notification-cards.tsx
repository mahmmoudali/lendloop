"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LOAN_STATUS_LABELS } from "@/lib/labels";
import { formatPrice } from "@/lib/money";
import { formatRange } from "@/lib/time";
import { useNotifications } from "@/lib/use-notifications";

const VISIBLE_MS = 10_000;
const FADE_MS = 300;

type Card = { key: string; title: string; text: string; href: string };
type Notifications = NonNullable<ReturnType<typeof useNotifications>>;

function describeReputation({
  averageRating,
}: Notifications["waiting"][number]["reputation"]) {
  return averageRating === null
    ? "No ratings yet"
    : `Rated ${averageRating.toFixed(1)} of 5`;
}

function toCards({ waiting, returns, updates }: Notifications): Card[] {
  return [
    ...waiting.map((loan) => ({
      key: loan._id,
      title: `${loan.borrowerName} wants your ${loan.toolName}`,
      text: `${formatRange(loan.startDate, loan.endDate)}, ${formatPrice(loan.totalCents)}. ${describeReputation(loan.reputation)}`,
      href: "/board/incoming",
    })),
    ...returns.map((loan) => ({
      key: `${loan._id}:returned`,
      title: `Is your ${loan.toolName} back?`,
      text: `${loan.borrowerName} says they returned it. Please confirm.`,
      href: "/board/incoming",
    })),
    ...updates.map((loan) => ({
      key: `${loan._id}:${loan.status}:${loan.returnRejected}`,
      title: loan.toolName,
      text: loan.returnRejected
        ? "The lender says they have not received it yet."
        : `Your request is now: ${LOAN_STATUS_LABELS[loan.status].toLowerCase()}`,
      href: "/board/requests",
    })),
  ];
}

/**
 * Shows a card for whatever arrives while the app is open. What was already
 * there on load is covered by the counts in the menu.
 */
export function NotificationCards() {
  const data = useNotifications();
  const [previous, setPrevious] = useState(data);
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const [cards, setCards] = useState<Card[]>([]);

  // Adjusting state while rendering, so a card never shows a frame late.
  if (data && data !== previous) {
    const current = toCards(data);
    setPrevious(data);
    // Only what is there now, so a second report of the same loan shows again.
    setKnown(new Set(current.map((card) => card.key)));
    if (known) {
      const fresh = current.filter((card) => !known.has(card.key));
      if (fresh.length > 0) setCards([...fresh, ...cards].slice(0, 4));
    }
  }

  return (
    <div
      role="status"
      aria-label="New notifications"
      className="pointer-events-none fixed inset-x-4 top-20 z-20 space-y-3 sm:left-auto sm:w-80"
    >
      {cards.map((card) => (
        <FloatingCard
          key={card.key}
          card={card}
          onClose={() =>
            setCards((all) => all.filter(({ key }) => key !== card.key))
          }
        />
      ))}
    </div>
  );
}

function FloatingCard({ card, onClose }: { card: Card; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (paused) return;
    const fade = setTimeout(() => setLeaving(true), VISIBLE_MS);
    return () => clearTimeout(fade);
  }, [paused]);

  useEffect(() => {
    if (!leaving) return;
    const remove = setTimeout(onClose, FADE_MS);
    return () => clearTimeout(remove);
  });

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`card-in pointer-events-auto flex items-start gap-2 rounded-xl border border-line border-l-4 border-l-brand bg-surface p-4 shadow-lg transition-opacity duration-300 ${leaving ? "opacity-0" : ""}`}
    >
      <Link href={card.href} onClick={onClose} className="min-w-0 flex-1">
        <p className="text-sm font-semibold wrap-anywhere">{card.title}</p>
        <p className="mt-0.5 text-sm text-muted">{card.text}</p>
        <p className="mt-2 text-sm font-medium text-brand-dark">View</p>
      </Link>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onClose}
        className="-m-1.5 cursor-pointer rounded-lg p-1.5 text-muted hover:bg-tile"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
