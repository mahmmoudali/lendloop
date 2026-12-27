import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  callAsN8n,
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
let loanId: Id<"loans">;

async function borrow() {
  const id = await borrower.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(1),
  });
  await lender.mutation(api.loans.approve, { loanId: id });
  return id;
}

async function signInAdmin() {
  const admin = await signIn(t, "Ada");
  await t.mutation(internal.users.setRole, {
    email: "ada@example.com",
    role: "admin",
  });
  return admin;
}

const reputation = async () =>
  (await lender.query(api.loans.listIncoming))[0].borrowerReputation;

beforeEach(async () => {
  vi.useFakeTimers();
  t = setup();
  lender = await signIn(t, "Lena");
  borrower = await signIn(t, "Bo");
  toolId = await lender.mutation(api.tools.create, DRILL);
  loanId = await borrow();
});
afterEach(() => vi.useRealTimers());

describe("returning a tool", () => {
  const notifications = (as: Member) =>
    as.query(api.loans.notifications, { today: day(0) });

  test("a report does not close the loan, the lender does", async () => {
    await borrower.mutation(api.loans.reportReturn, { loanId });
    expect((await borrower.query(api.loans.listMine))[0]).toMatchObject({
      status: "approved",
      returnReported: true,
    });
    expect((await notifications(lender)).returns).toMatchObject([
      { _id: loanId, borrowerName: "Bo" },
    ]);
    await expect(
      borrower.mutation(api.loans.reportReturn, { loanId }),
    ).rejects.toEqual(errorCode("CONFLICT"));

    await lender.mutation(api.loans.markReturned, { loanId });
    expect((await borrower.query(api.loans.listMine))[0]).toMatchObject({
      status: "returned",
      returnReported: false,
    });
    expect((await notifications(lender)).returns).toEqual([]);
  });

  test("each side can only do its own part", async () => {
    const hidden = errorCode("NOT_FOUND");
    await expect(
      lender.mutation(api.loans.reportReturn, { loanId }),
    ).rejects.toEqual(hidden);
    await borrower.mutation(api.loans.reportReturn, { loanId });
    await expect(
      borrower.mutation(api.loans.rejectReturn, { loanId }),
    ).rejects.toEqual(hidden);
  });

  test("reminders pause on a report and resume when it is rejected", async () => {
    vi.setSystemTime(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const reminders = async () =>
      (await callAsN8n(t, "overdue-loans", {})).body.reminders;

    await borrower.mutation(api.loans.reportReturn, { loanId });
    expect(await reminders()).toEqual([]);

    await lender.mutation(api.loans.rejectReturn, { loanId });
    expect(await reminders()).toHaveLength(1);
    expect((await notifications(borrower)).updates).toMatchObject([
      { returnRejected: true },
    ]);
    await borrower.mutation(api.loans.reportReturn, { loanId });
  });
});

describe("ratings", () => {
  test("average and earlier requests are shown with a new request", async () => {
    await lender.mutation(api.loans.markReturned, { loanId, rating: 5 });
    await lender.mutation(api.loans.markReturned, {
      loanId: await borrow(),
      rating: 2,
    });
    await lender.mutation(api.loans.markReturned, { loanId: await borrow() });
    await borrower.mutation(api.loans.request, {
      toolId,
      startDate: day(0),
      endDate: day(1),
    });
    expect(await reputation()).toEqual({
      earlierRequests: 3,
      ratingCount: 2,
      averageRating: 3.5,
    });
  });

  test("must be 1 to 5 whole stars, and a note needs stars", async () => {
    for (const rating of [0, 6, 4.5, NaN]) {
      await expect(
        lender.mutation(api.loans.markReturned, { loanId, rating }),
      ).rejects.toEqual(errorCode("INVALID"));
    }
    await expect(
      lender.mutation(api.loans.markReturned, { loanId, ratingNote: "Hm" }),
    ).rejects.toEqual(errorCode("INVALID"));
  });

  test("the note reaches the lender and admins, not the borrower", async () => {
    const ratingNote = "Came back dirty";
    await lender.mutation(api.loans.markReturned, {
      loanId,
      rating: 2,
      ratingNote,
    });
    const admin = await signInAdmin();
    expect(await admin.query(api.admin.listRatings)).toMatchObject([
      { rating: 2, note: ratingNote, review: "new", borrowerName: "Bo" },
    ]);
    const mine = await borrower.query(api.loans.listMine);
    expect(mine[0].rating).toBe(2);
    expect(JSON.stringify(mine)).not.toContain(ratingNote);
  });

  test("admins can remove a rating and bring it back", async () => {
    await lender.mutation(api.loans.markReturned, { loanId, rating: 1 });
    await borrower.mutation(api.loans.request, {
      toolId,
      startDate: day(0),
      endDate: day(1),
    });
    const admin = await signInAdmin();
    const review = (as: Member, decision: "kept" | "removed") =>
      as.mutation(api.admin.reviewRating, { loanId, decision });

    await expect(review(lender, "removed")).rejects.toEqual(
      errorCode("FORBIDDEN"),
    );
    await expect(borrower.query(api.admin.listRatings)).rejects.toEqual(
      errorCode("FORBIDDEN"),
    );
    await review(admin, "removed");
    expect(await reputation()).toMatchObject({ averageRating: null });
    await review(admin, "kept");
    expect(await reputation()).toMatchObject({ averageRating: 1 });
  });
});
