"use client";

import { ConvexError } from "convex/values";
import { useState } from "react";

export function errorMessage(error: unknown) {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: string };
    if (data.message) return data.message;
  }
  return "Something went wrong. Please try again.";
}

/** Tracks the pending and error state of one user action. */
export function useSubmit() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setPending(false);
    }
  }

  return { submit, pending, error };
}
