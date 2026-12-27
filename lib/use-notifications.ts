"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useToday } from "./time";

/** Convex shares one subscription between all components that call this. */
export function useNotifications() {
  return useQuery(api.loans.notifications, { today: useToday() });
}
