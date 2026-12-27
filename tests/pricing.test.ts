import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  day,
  DRILL,
  errorCode,
  setup,
  signIn,
  type Member,
  type T,
} from "./helpers";

let t: T;
let lender: Member;
let borrower: Member;
let toolId: Id<"tools">;

beforeEach(async () => {
  vi.useFakeTimers();
  t = setup();
  lender = await signIn(t, "Lena");
  borrower = await signIn(t, "Bo");
  toolId = await lender.mutation(api.tools.create, DRILL);
});
afterEach(() => vi.useRealTimers());

/** Three days, so $30.00 listed and $21.00 at least. */
const offer = (offerCents?: number) =>
  borrower.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(2),
    offerCents,
  });

test("the listed total is computed on the server", async () => {
  await offer();
  expect((await borrower.query(api.loans.listMine))[0]).toMatchObject({
    listedTotalCents: 3000,
    totalCents: 3000,
  });
});

test("accepts offers down to the minimum", async () => {
  await offer(2100);
  expect((await lender.query(api.loans.listIncoming))[0]).toMatchObject({
    listedTotalCents: 3000,
    totalCents: 2100,
  });
});

test("refuses offers that are too low, too high or malformed", async () => {
  const invalid = errorCode("INVALID");
  for (const cents of [2099, 3001, -1, 2500.5, NaN]) {
    await expect(offer(cents)).rejects.toEqual(invalid);
  }
});

test("refuses any offer when the lender takes none", async () => {
  await lender.mutation(api.tools.update, {
    toolId,
    ...DRILL,
    minDailyPriceCents: undefined,
  });
  const [tool] = await borrower.query(api.tools.list, { today: day(0) });
  expect(tool.negotiable).toBe(false);
  await expect(offer(2900)).rejects.toEqual(errorCode("INVALID"));
  await offer(3000);
});

test("only the owner ever sees the minimum", async () => {
  const [tool] = await borrower.query(api.tools.list, { today: day(0) });
  expect(tool).toMatchObject({ dailyPriceCents: 1000, negotiable: true });
  expect(tool).not.toHaveProperty("minDailyPriceCents");

  const error = await offer(100).catch((cause) => cause);
  expect(JSON.stringify(error.data)).not.toMatch(/7|21/);

  const [own] = await lender.query(api.tools.listMine, { today: day(0) });
  expect(own.minDailyPriceCents).toBe(700);
});

test("a later price change does not touch an existing request", async () => {
  await offer();
  await lender.mutation(api.tools.update, {
    toolId,
    ...DRILL,
    dailyPriceCents: 5000,
  });
  expect((await borrower.query(api.loans.listMine))[0].totalCents).toBe(3000);
});

test("rejects impossible prices", async () => {
  const invalid = errorCode("INVALID");
  for (const prices of [
    { dailyPriceCents: -1 },
    { dailyPriceCents: 10.5 },
    { dailyPriceCents: 100_001 },
    { dailyPriceCents: 500, minDailyPriceCents: 600 },
  ]) {
    await expect(
      lender.mutation(api.tools.create, { ...DRILL, ...prices }),
    ).rejects.toEqual(invalid);
  }
});

test("listings without a price are free", async () => {
  await t.run((ctx) =>
    ctx.db.patch("tools", toolId, {
      dailyPriceCents: undefined,
      minDailyPriceCents: undefined,
    }),
  );
  await offer();
  expect((await borrower.query(api.loans.listMine))[0].totalCents).toBe(0);
});

test("the pickup note is only for the two people on the loan", async () => {
  const pickupNote = "Ring twice at 12 Elm Street";
  const loanId = await offer();
  await lender.mutation(api.loans.approve, { loanId, pickupNote });
  expect((await borrower.query(api.loans.listMine))[0].pickupNote).toBe(
    pickupNote,
  );

  const admin = await signIn(t, "Ada");
  await t.mutation(internal.users.setRole, {
    email: "ada@example.com",
    role: "admin",
  });
  const events = await t.run((ctx) =>
    ctx.db.query("automationEvents").collect(),
  );
  const payloads = await Promise.all(
    events.map(({ _id }) =>
      t.query(internal.outbox.getPayload, { eventId: _id }),
    ),
  );
  expect(payloads.at(-1)).toMatchObject({ type: "loan_approved" });
  const visible = JSON.stringify([
    payloads,
    await admin.query(api.admin.listLoans),
    await admin.query(api.tools.list, { today: day(0) }),
  ]);
  expect(visible).not.toContain("Elm Street");
});

test("rejects a pickup note that is too long", async () => {
  const loanId = await offer();
  await expect(
    lender.mutation(api.loans.approve, {
      loanId,
      pickupNote: "x".repeat(301),
    }),
  ).rejects.toEqual(errorCode("INVALID"));
});
