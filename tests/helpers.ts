/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { addDays, utcToday } from "../convex/lib/dates";
import { signedHeaders } from "../convex/lib/signing";

const modules = import.meta.glob("../convex/**/*.*s");

export const TO_N8N = "test-secret-convex-to-n8n-0123456789abcdef";
export const FROM_N8N = "test-secret-n8n-to-convex-0123456789abcdef";

export function setup() {
  process.env.CLERK_JWT_ISSUER_DOMAIN = "https://clerk.test";
  process.env.N8N_LOAN_EVENTS_URL = "https://n8n.test/webhook/loan-events";
  process.env.CONVEX_TO_N8N_SECRET = TO_N8N;
  process.env.N8N_TO_CONVEX_SECRET = FROM_N8N;
  return convexTest(schema, modules);
}

export type T = ReturnType<typeof setup>;

export async function signIn(t: T, name: string) {
  const as = t.withIdentity({
    subject: name,
    name: `${name} Tester`,
    email: `${name.toLowerCase()}@example.com`,
  });
  await as.mutation(api.users.ensure);
  return as;
}

export type Member = Awaited<ReturnType<typeof signIn>>;

export const DRILL = {
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries",
  dailyPriceCents: 1000,
  minDailyPriceCents: 700,
} as const;

export const day = (offset: number) => addDays(utcToday(), offset);

/** A call as n8n would make it. */
export async function callAsN8n(
  t: T,
  operation: string,
  payload: unknown,
  headers?: Record<string, string>,
) {
  const body = JSON.stringify(payload);
  const response = await t.fetch(`/automation/${operation}`, {
    method: "POST",
    body,
    headers: headers ?? (await signedHeaders(FROM_N8N, operation, body)),
  });
  return { status: response.status, body: await response.json() };
}

/** Matches the ConvexError thrown by appError(). */
export const errorCode = (code: string) =>
  expect.objectContaining({ data: expect.objectContaining({ code }) });
