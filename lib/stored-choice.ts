"use client";

import { useSyncExternalStore } from "react";

/**
 * A small display preference that is remembered in this browser and shared by
 * every component that uses it. The first option is the default.
 */
function storedChoice<T extends string>(key: string, options: readonly T[]) {
  const listeners = new Set<() => void>();
  // Used when the browser blocks storage; lasts until the page is reloaded.
  let fallback = options[0];

  function read(): T {
    try {
      const stored = localStorage.getItem(key);
      return options.find((option) => option === stored) ?? options[0];
    } catch {
      return fallback;
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", listener);
    };
  }

  function set(value: T) {
    fallback = value;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage is blocked. The choice still applies to this visit.
    }
    listeners.forEach((listener) => listener());
  }

  const useChoice = () =>
    useSyncExternalStore<T>(subscribe, read, () => options[0]);
  return [useChoice, set] as const;
}

export const [useLayout, setLayout] = storedChoice("lendloop:layout", [
  "grid",
  "list",
]);

export const [useSidebar, setSidebar] = storedChoice("lendloop:sidebar", [
  "open",
  "minimized",
]);
