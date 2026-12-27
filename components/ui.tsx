"use client";

import { useEffect, useId, useRef } from "react";

const BUTTON_STYLES = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-line bg-surface hover:border-muted",
  danger: "border border-brick/40 bg-surface text-brick hover:border-brick",
};

export function buttonClass(variant: keyof typeof BUTTON_STYLES = "primary") {
  return `inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${BUTTON_STYLES[variant]}`;
}

export function Button({
  variant = "primary",
  type = "button",
  ...props
}: React.ComponentProps<"button"> & { variant?: keyof typeof BUTTON_STYLES }) {
  return <button type={type} className={buttonClass(variant)} {...props} />;
}

const BADGE_STYLES = {
  brand: "bg-brand-soft text-brand-dark",
  green: "bg-green-soft text-green",
  amber: "bg-amber-soft text-amber",
  red: "bg-brick-soft text-brick",
  gray: "bg-line/60 text-muted",
};

export function Badge({
  tone,
  children,
}: {
  tone: keyof typeof BADGE_STYLES;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${BADGE_STYLES[tone]}`}
    >
      {children}
    </span>
  );
}

export const inputClass =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-base sm:text-sm";

export function Field({
  label,
  children,
}: {
  label: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

export function ErrorNote({ children }: { children: string | null }) {
  return (
    <div role="alert">
      {children && (
        <p className="rounded-lg bg-brick-soft px-3 py-2 text-sm text-brick">
          {children}
        </p>
      )}
    </div>
  );
}

/** A labelled value on a soft background. */
export function Tile({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-tile px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

export function CountBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white tabular-nums">
      {count > 9 ? "9+" : count}
    </span>
  );
}

export function Loading() {
  return (
    <p role="status" className="py-12 text-center text-sm text-muted">
      Loading…
    </p>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-14 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 text-sm text-muted">{children}</div>
    </div>
  );
}

export function PageHeader({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h1>
      {children}
    </div>
  );
}

/** Native dialog: focus trapping and Escape come with the browser. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-ink shadow-xl"
    >
      <h2 id={titleId} className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** Asks once more before something that can't be undone. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">{message}</p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
