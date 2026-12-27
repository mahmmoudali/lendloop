import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { day, DRILL, errorCode, setup, signIn, type T } from "./helpers";

let t: T;
beforeEach(() => {
  vi.useFakeTimers();
  t = setup();
});
afterEach(() => vi.useRealTimers());

const makeAdmin = (email: string) =>
  t.mutation(internal.users.setRole, { email, role: "admin" });

async function lentDrill() {
  const lender = await signIn(t, "Lena");
  const borrower = await signIn(t, "Bo");
  const toolId = await lender.mutation(api.tools.create, DRILL);
  const loanId = await borrower.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(2),
  });
  return { lender, borrower, toolId, loanId };
}

describe("signed out", () => {
  test("sees only name and category of available tools", async () => {
    const { lender, loanId } = await lentDrill();
    const today = day(0);
    expect(await t.query(api.tools.listPublic, { today })).toEqual([
      { name: DRILL.name, category: DRILL.category },
    ]);
    await lender.mutation(api.loans.approve, { loanId });
    expect(await t.query(api.tools.listPublic, { today })).toEqual([]);
  });

  test("cannot read the board or write anything", async () => {
    const denied = errorCode("UNAUTHENTICATED");
    await expect(
      t.query(api.tools.list, { today: day(0) }),
    ).rejects.toEqual(denied);
    await expect(t.query(api.loans.listMine)).rejects.toEqual(denied);
    await expect(t.mutation(api.tools.create, DRILL)).rejects.toEqual(denied);
    await expect(t.query(api.admin.listLoans)).rejects.toEqual(denied);
  });
});

describe("users", () => {
  test("without a name in Clerk choose one, and keep it", async () => {
    const as = t.withIdentity({ subject: "Nia", email: "nia@example.com" });
    await as.mutation(api.users.ensure);
    expect(await as.query(api.users.me)).toMatchObject({ needsName: true });

    for (const name of [" ", "x".repeat(41), "nia@example.com"]) {
      await expect(as.mutation(api.users.setName, { name })).rejects.toEqual(
        errorCode("INVALID"),
      );
    }
    await as.mutation(api.users.setName, { name: " Nia  Stone " });
    await as.mutation(api.users.ensure);
    expect(await as.query(api.users.me)).toMatchObject({
      name: "Nia Stone",
      needsName: false,
    });
  });

  test("cannot join with an unverified email", async () => {
    const as = t.withIdentity({
      subject: "Eve",
      email: "lena@example.com",
      emailVerified: false,
    });
    await expect(as.mutation(api.users.ensure)).rejects.toEqual(
      errorCode("FORBIDDEN"),
    );
  });

  test("cannot edit or delete someone else's listing", async () => {
    const { borrower, toolId } = await lentDrill();
    const denied = errorCode("FORBIDDEN");
    await expect(
      borrower.mutation(api.tools.update, { toolId, ...DRILL, name: "Mine" }),
    ).rejects.toEqual(denied);
    await expect(
      borrower.mutation(api.tools.remove, { toolId }),
    ).rejects.toEqual(denied);
  });

  test("cannot act on the other side of a loan, or on a stranger's", async () => {
    const { lender, borrower, loanId } = await lentDrill();
    const stranger = await signIn(t, "Sam");
    const hidden = errorCode("NOT_FOUND");
    for (const as of [borrower, stranger]) {
      for (const action of ["approve", "decline", "markReturned"] as const) {
        await expect(
          as.mutation(api.loans[action], { loanId }),
        ).rejects.toEqual(hidden);
      }
    }
    for (const as of [lender, stranger]) {
      await expect(
        as.mutation(api.loans.cancel, { loanId }),
      ).rejects.toEqual(hidden);
    }
    expect(await stranger.query(api.loans.listMine)).toEqual([]);
    expect(await stranger.query(api.loans.listIncoming)).toEqual([]);
  });

  test("cannot use admin functions", async () => {
    const user = await signIn(t, "Una");
    const denied = errorCode("FORBIDDEN");
    const userId = await t.run(
      async (ctx) => (await ctx.db.query("users").first())!._id,
    );
    await expect(user.query(api.admin.listLoans)).rejects.toEqual(denied);
    await expect(user.query(api.admin.listMembers)).rejects.toEqual(denied);
    await expect(user.query(api.admin.automationHealth)).rejects.toEqual(
      denied,
    );
    await expect(
      user.mutation(api.admin.setTrustedLender, { userId, trusted: true }),
    ).rejects.toEqual(denied);
  });

  test("never see another member's email", async () => {
    const { lender, borrower } = await lentDrill();
    const visible = JSON.stringify([
      await borrower.query(api.tools.list, { today: day(0) }),
      await borrower.query(api.loans.listMine),
      await lender.query(api.loans.listIncoming),
    ]);
    expect(visible).not.toContain("@example.com");
    expect(visible).not.toContain("Tester");
  });
});

describe("admins", () => {
  test("can remove any listing, see all loans and mark trusted lenders", async () => {
    const { lender, toolId } = await lentDrill();
    const admin = await signIn(t, "Ada");
    await makeAdmin("ada@example.com");

    expect(await admin.query(api.admin.listLoans)).toHaveLength(1);
    const members = await admin.query(api.admin.listMembers);
    const lena = members.find((member) => member.name === "Lena Tester")!;
    await admin.mutation(api.admin.setTrustedLender, {
      userId: lena._id,
      trusted: true,
    });
    expect(await lender.query(api.users.me)).toMatchObject({
      trustedLender: true,
      role: "user",
    });

    await admin.mutation(api.tools.remove, { toolId });
    expect(await admin.query(api.tools.list, { today: day(0) })).toEqual([]);
    const [loan] = await admin.query(api.admin.listLoans);
    expect(loan.status).toBe("declined");
  });

  test("cannot edit a listing or decide on a loan for someone else", async () => {
    const { toolId, loanId } = await lentDrill();
    const admin = await signIn(t, "Ada");
    await makeAdmin("ada@example.com");
    await expect(
      admin.mutation(api.tools.update, { toolId, ...DRILL }),
    ).rejects.toEqual(errorCode("FORBIDDEN"));
    await expect(
      admin.mutation(api.loans.approve, { loanId }),
    ).rejects.toEqual(errorCode("NOT_FOUND"));
  });

  test("keep their role when they sign in again", async () => {
    const admin = await signIn(t, "Ada");
    await makeAdmin("ada@example.com");
    await admin.mutation(api.users.ensure);
    expect(await admin.query(api.users.me)).toMatchObject({ role: "admin" });
  });
});
