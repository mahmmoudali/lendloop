import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { signedHeaders, verifySignature } from "../convex/lib/signing";
import {
  callAsN8n,
  day,
  DRILL,
  FROM_N8N,
  setup,
  signIn,
  TO_N8N,
  type Member,
  type T,
} from "./helpers";

const DAY = 24 * 60 * 60 * 1000;

let t: T;
let lender: Member;
let borrower: Member;
let loanId: Id<"loans">;
let webhook: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  webhook = vi.fn<typeof fetch>(async () => new Response(null, { status: 202 }));
  vi.stubGlobal("fetch", webhook);
  t = setup();
  lender = await signIn(t, "Lena");
  borrower = await signIn(t, "Bo");
  const toolId = await lender.mutation(api.tools.create, DRILL);
  loanId = await borrower.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(1),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const events = () =>
  t.run((ctx) => ctx.db.query("automationEvents").collect());
const flush = () => t.finishAllScheduledFunctions(vi.runAllTimers);

describe("outgoing webhook", () => {
  test("is signed and carries only what the message needs", async () => {
    await flush();
    expect(webhook).toHaveBeenCalledTimes(1);
    const [url, init] = webhook.mock.calls[0];
    expect(url).toBe("https://n8n.test/webhook/loan-events");
    const body = init!.body as string;
    expect(JSON.parse(body)).toEqual({
      eventId: (await events())[0]._id,
      type: "loan_requested",
      recipient: { email: "lena@example.com", firstName: "Lena" },
      loan: {
        toolName: DRILL.name,
        startDate: day(0),
        endDate: day(1),
        totalCents: 2000,
      },
      requesterFirstName: "Bo",
    });
    const headers = new Headers(init!.headers);
    expect(await verifySignature(TO_N8N, "loan-event", body, headers)).toBe(
      true,
    );
  });

  test("is retried with backoff, then shown to admins as failed", async () => {
    webhook.mockImplementation(async () => new Response(null, { status: 500 }));
    await flush();
    expect(webhook).toHaveBeenCalledTimes(5);
    expect(await events()).toMatchObject([
      { status: "failed", failedAttempts: 5 },
    ]);

    const admin = await signIn(t, "Ada");
    await t.mutation(internal.users.setRole, {
      email: "ada@example.com",
      role: "admin",
    });
    const health = await admin.query(api.admin.automationHealth);
    expect(health.failedEvents).toHaveLength(1);

    webhook.mockImplementation(async () => new Response(null, { status: 202 }));
    await admin.mutation(api.admin.retryEvent, {
      eventId: health.failedEvents[0]._id,
    });
    await flush();
    expect(webhook).toHaveBeenCalledTimes(6);
  });

  test("being accepted is not enough: silence from n8n is swept up", async () => {
    await flush();
    expect(await events()).toMatchObject([{ status: "queued" }]);
    vi.setSystemTime(Date.now() + 20 * 60 * 1000);
    await t.mutation(internal.outbox.sweepStale);
    await flush();
    expect(webhook).toHaveBeenCalledTimes(2);
  });
});

describe("signature check", () => {
  test("rejects unsigned, tampered, expired and misdirected calls", async () => {
    const body = "{}";
    const good = await signedHeaders(FROM_N8N, "overdue-loans", body);
    const attempts = [
      {},
      { ...good, "x-lendloop-signature": "0".repeat(64) },
      await signedHeaders(TO_N8N, "overdue-loans", body),
      await signedHeaders(FROM_N8N, "event-claim", body),
      await signedHeaders(FROM_N8N, "overdue-loans", '{"a":1}'),
      await signedHeaders(FROM_N8N, "overdue-loans", body, Date.now() - 6e5),
    ];
    for (const headers of attempts) {
      const result = await callAsN8n(t, "overdue-loans", {}, headers);
      expect(result.status).toBe(401);
    }
    expect((await callAsN8n(t, "overdue-loans", {}, good)).status).toBe(200);
  });

  test("answers 400 to a signed but malformed body", async () => {
    const result = await callAsN8n(t, "event-result", { outcome: "maybe" });
    expect(result.status).toBe(400);
  });
});

describe("claim and result", () => {
  test("one event is sent once, however often calls repeat", async () => {
    const [{ _id: eventId }] = await events();
    const claim = (executionId: string) =>
      callAsN8n(t, "event-claim", { eventId, executionId });
    const sent = { eventId, executionId: "1", outcome: "sent" };

    expect((await claim("1")).body).toEqual({ claimed: true });
    expect((await claim("1")).body).toEqual({ claimed: true });
    expect((await claim("2")).body).toEqual({ claimed: false });

    expect((await callAsN8n(t, "event-result", sent)).body).toEqual({
      recorded: true,
    });
    const [first] = await events();
    vi.setSystemTime(Date.now() + 60_000);
    expect((await callAsN8n(t, "event-result", sent)).body).toEqual({
      recorded: false,
    });
    expect(await events()).toEqual([first]);
    expect((await claim("3")).body).toEqual({ claimed: false });
  });

  test("a repeated failure report counts once", async () => {
    const [{ _id: eventId }] = await events();
    await callAsN8n(t, "event-claim", { eventId, executionId: "1" });
    const failed = { eventId, executionId: "1", outcome: "failed" };
    await callAsN8n(t, "event-result", failed);
    await callAsN8n(t, "event-result", failed);
    expect(await events()).toMatchObject([
      { status: "queued", failedAttempts: 1 },
    ]);
  });

  test("ignores ids that do not exist", async () => {
    const claim = { eventId: "nonsense", executionId: "1" };
    expect(await callAsN8n(t, "event-claim", claim)).toEqual({
      status: 200,
      body: { claimed: false },
    });
  });
});

describe("overdue reminders", () => {
  const fetchReminders = async () =>
    (await callAsN8n(t, "overdue-loans", {})).body.reminders;

  beforeEach(async () => {
    await lender.mutation(api.loans.approve, { loanId });
  });

  test("go out once per day, only while the loan is overdue", async () => {
    vi.setSystemTime(Date.now() + DAY);
    expect(await fetchReminders()).toEqual([]);

    vi.setSystemTime(Date.now() + DAY);
    const [reminder] = await fetchReminders();
    expect(reminder).toEqual({
      eventId: expect.any(String),
      recipient: { email: "bo@example.com", firstName: "Bo" },
      loan: { toolName: DRILL.name, endDate: day(-1), daysOverdue: 1 },
    });

    // A second run before anything was sent reuses the same event.
    expect(await fetchReminders()).toEqual([reminder]);

    const { eventId } = reminder;
    await callAsN8n(t, "event-claim", { eventId, executionId: "1" });
    expect(await fetchReminders()).toEqual([]);
    await callAsN8n(t, "event-result", {
      eventId,
      executionId: "1",
      outcome: "sent",
    });
    expect(await fetchReminders()).toEqual([]);
    const [loan] = await borrower.query(api.loans.listMine);
    expect(loan.activity[0]).toMatchObject({
      type: "overdue_reminder",
      status: "sent",
    });

    vi.setSystemTime(Date.now() + DAY);
    const [next] = await fetchReminders();
    expect(next.eventId).not.toBe(eventId);
  });

  test("are skipped when the tool comes back in the meantime", async () => {
    vi.setSystemTime(Date.now() + 2 * DAY);
    const [{ eventId }] = await fetchReminders();
    await lender.mutation(api.loans.markReturned, { loanId });
    const claim = { eventId, executionId: "1" };
    expect((await callAsN8n(t, "event-claim", claim)).body).toEqual({
      claimed: false,
    });
  });

  test("a failed one is offered again on the next run", async () => {
    vi.setSystemTime(Date.now() + 2 * DAY);
    const [{ eventId }] = await fetchReminders();
    await callAsN8n(t, "event-claim", { eventId, executionId: "1" });
    await callAsN8n(t, "event-result", {
      eventId,
      executionId: "1",
      outcome: "failed",
    });
    expect(await fetchReminders()).toMatchObject([{ eventId }]);
  });
});

test("workflow errors are stored once per execution", async () => {
  const report = {
    executionId: "42",
    workflowName: "Overdue reminders",
    nodeName: "Send reminder",
    message: "Connection refused",
  };
  await callAsN8n(t, "workflow-error", report);
  await callAsN8n(t, "workflow-error", report);
  const stored = await t.run((ctx) => ctx.db.query("workflowErrors").collect());
  expect(stored).toHaveLength(1);
});
