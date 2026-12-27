import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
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

const request = (as: Member, from: number, to: number) =>
  as.mutation(api.loans.request, {
    toolId,
    startDate: day(from),
    endDate: day(to),
  });

const updatesFor = async (as: Member) =>
  (await as.query(api.loans.notifications, { today: day(0) })).updates;

test("request, approve, return", async () => {
  const loanId = await request(borrower, 0, 2);
  await lender.mutation(api.loans.approve, { loanId });
  const [onLoan] = await borrower.query(api.tools.list, { today: day(0) });
  expect(onLoan.status).toBe("on_loan");

  await lender.mutation(api.loans.markReturned, { loanId });
  const [free] = await borrower.query(api.tools.list, { today: day(0) });
  expect(free.status).toBe("available");
  await expect(
    lender.mutation(api.loans.markReturned, { loanId }),
  ).rejects.toEqual(errorCode("CONFLICT"));
});

test("the board leaves out your own tools", async () => {
  const today = day(0);
  expect(await lender.query(api.tools.list, { today })).toEqual([]);
  expect(await lender.query(api.tools.listMine, { today })).toHaveLength(1);
  expect(await borrower.query(api.tools.list, { today })).toHaveLength(1);
});

test("a future booking leaves the tool available today", async () => {
  const loanId = await request(borrower, 5, 7);
  await lender.mutation(api.loans.approve, { loanId });
  const [tool] = await borrower.query(api.tools.list, { today: day(0) });
  expect(tool).toMatchObject({
    status: "available",
    booked: [{ startDate: day(5), endDate: day(7) }],
  });
});

test("rejects bad date ranges", async () => {
  const invalid = errorCode("INVALID");
  await expect(request(borrower, -3, 1)).rejects.toEqual(invalid);
  await expect(request(borrower, 4, 2)).rejects.toEqual(invalid);
  await expect(request(borrower, 0, 30)).rejects.toEqual(invalid);
  await expect(request(borrower, 200, 201)).rejects.toEqual(invalid);
  await expect(
    borrower.mutation(api.loans.request, {
      toolId,
      startDate: "2026-02-31",
      endDate: "2026-02-31",
    }),
  ).rejects.toEqual(invalid);
});

test("nobody can borrow their own tool or ask twice", async () => {
  await expect(request(lender, 0, 1)).rejects.toEqual(errorCode("INVALID"));
  await request(borrower, 0, 1);
  await expect(request(borrower, 3, 4)).rejects.toEqual(errorCode("CONFLICT"));
});

test("approving one request declines the ones it overlaps", async () => {
  const other = await signIn(t, "Sam");
  const third = await signIn(t, "Kim");
  const first = await request(borrower, 1, 3);
  await request(other, 3, 5);
  await request(third, 6, 7);
  await lender.mutation(api.loans.approve, { loanId: first });

  expect((await other.query(api.loans.listMine))[0].status).toBe("declined");
  expect((await third.query(api.loans.listMine))[0].status).toBe("pending");
  await expect(request(other, 2, 2)).rejects.toEqual(errorCode("CONFLICT"));
});

test("an overdue tool cannot be booked until it is back", async () => {
  const loanId = await request(borrower, 0, 1);
  await lender.mutation(api.loans.approve, { loanId });
  vi.setSystemTime(Date.now() + 5 * 24 * 60 * 60 * 1000);

  const other = await signIn(t, "Sam");
  await expect(request(other, 1, 2)).rejects.toEqual(errorCode("CONFLICT"));
  await lender.mutation(api.loans.markReturned, { loanId });
  await request(other, 1, 2);
});

test("borrowers can cancel before the start, not after", async () => {
  const upcoming = await request(borrower, 3, 4);
  await lender.mutation(api.loans.approve, { loanId: upcoming });
  await borrower.mutation(api.loans.cancel, { loanId: upcoming });
  expect(await updatesFor(borrower)).toEqual([]);

  const started = await request(borrower, 0, 1);
  await lender.mutation(api.loans.approve, { loanId: started });
  await expect(
    borrower.mutation(api.loans.cancel, { loanId: started }),
  ).rejects.toEqual(errorCode("CONFLICT"));
});

test("owners cannot delete a tool that is out on loan", async () => {
  const loanId = await request(borrower, 0, 1);
  await lender.mutation(api.loans.approve, { loanId });
  await expect(
    lender.mutation(api.tools.remove, { toolId }),
  ).rejects.toEqual(errorCode("CONFLICT"));
});

test("limits how many requests one person can send per day", async () => {
  for (let i = 0; i < 20; i++) {
    const loanId = await request(borrower, 0, 1);
    await borrower.mutation(api.loans.cancel, { loanId });
  }
  await expect(request(borrower, 0, 1)).rejects.toEqual(
    errorCode("RATE_LIMITED"),
  );
});

test("the board shows your own request until it is over", async () => {
  const mine = async (as: Member) =>
    (await as.query(api.tools.list, { today: day(0) }))[0].myRequest;
  const other = await signIn(t, "Sam");
  expect(await mine(borrower)).toBeNull();

  const loanId = await request(borrower, 0, 1);
  expect(await mine(borrower)).toBe("pending");
  expect(await mine(other)).toBeNull();

  await lender.mutation(api.loans.approve, { loanId });
  expect(await mine(borrower)).toBe("approved");
  await expect(request(borrower, 5, 6)).rejects.toEqual(errorCode("CONFLICT"));

  await lender.mutation(api.loans.markReturned, { loanId });
  expect(await mine(borrower)).toBeNull();
});

describe("notifications", () => {
  test("lenders see what waits for them until they answer", async () => {
    const waiting = async () =>
      (await lender.query(api.loans.notifications, { today: day(0) })).waiting;
    const loanId = await request(borrower, 0, 1);
    expect(await waiting()).toMatchObject([
      { _id: loanId, borrowerName: "Bo", totalCents: 2000 },
    ]);
    await lender.mutation(api.loans.markUpdatesSeen);
    expect(await waiting()).toHaveLength(1);
    await lender.mutation(api.loans.decline, { loanId });
    expect(await waiting()).toEqual([]);
  });

  test("borrowers see every answer until they look", async () => {
    const loanId = await request(borrower, 0, 1);
    expect(await updatesFor(borrower)).toEqual([]);
    await lender.mutation(api.loans.approve, { loanId });
    expect(await updatesFor(borrower)).toMatchObject([{ status: "approved" }]);

    // Someone else looking at their own page changes nothing for Bo.
    await lender.mutation(api.loans.markUpdatesSeen);
    expect(await updatesFor(borrower)).toHaveLength(1);
    await borrower.mutation(api.loans.markUpdatesSeen);
    expect(await updatesFor(borrower)).toEqual([]);

    await lender.mutation(api.loans.markReturned, { loanId });
    expect(await updatesFor(borrower)).toMatchObject([{ status: "returned" }]);
  });

  test("automatic declines count as news too", async () => {
    const other = await signIn(t, "Sam");
    const loanId = await request(borrower, 0, 1);
    await request(other, 1, 2);
    await lender.mutation(api.loans.approve, { loanId });
    expect(await updatesFor(other)).toMatchObject([{ status: "declined" }]);
  });

  test("so does a removed listing", async () => {
    await request(borrower, 0, 1);
    await lender.mutation(api.tools.remove, { toolId });
    expect(await updatesFor(borrower)).toMatchObject([{ status: "declined" }]);
  });
});
