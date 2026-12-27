import { v, type ObjectType } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { describeAvailability, openLoans } from "./lib/availability";
import { assertDate } from "./lib/dates";
import { appError } from "./lib/errors";
import { userMutation, userQuery, type UserMutationCtx } from "./lib/functions";
import { firstName } from "./lib/names";
import { assertPrices } from "./lib/pricing";
import { openRequests } from "./lib/requests";
import { transitionLoan } from "./outbox";
import { categoryValidator, conditionValidator } from "./validators";

const PUBLIC_LIMIT = 60;
const BROWSE_LIMIT = 200;
const MAX_TOOLS_PER_USER = 100;

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
  dailyPriceCents: v.number(),
  /** Leave out to refuse offers. */
  minDailyPriceCents: v.optional(v.number()),
};

function cleanFields(fields: ObjectType<typeof toolFields>) {
  // Collapsing whitespace also strips line breaks, which matters because the
  // name ends up in email subjects.
  const name = fields.name.replace(/\s+/g, " ").trim();
  const description = fields.description.trim();
  if (name.length < 2 || name.length > 80) {
    throw appError("INVALID", "The name must be 2 to 80 characters long.");
  }
  if (description.length < 1 || description.length > 500) {
    throw appError("INVALID", "The description must be 1 to 500 characters.");
  }
  assertPrices(fields.dailyPriceCents, fields.minDailyPriceCents);
  return {
    ...fields,
    name,
    description,
    // Set even when undefined, so an update can switch offers off again.
    minDailyPriceCents: fields.minDailyPriceCents,
  };
}

async function getTool(ctx: UserMutationCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get("tools", toolId);
  if (!tool) throw appError("NOT_FOUND", "That listing no longer exists.");
  return tool;
}

/**
 * The only function that works without signing in. It returns exactly two
 * fields: no ids, owners, descriptions or dates.
 */
export const listPublic = query({
  args: { today: v.string() },
  returns: v.array(v.object({ name: v.string(), category: categoryValidator })),
  handler: async (ctx, args) => {
    assertDate(args.today);
    const tools = await ctx.db.query("tools").order("desc").take(PUBLIC_LIMIT);
    const available = [];
    for (const tool of tools) {
      const { status } = describeAvailability(
        await openLoans(ctx, tool._id),
        args.today,
      );
      if (status === "available") {
        available.push({ name: tool.name, category: tool.category });
      }
    }
    return available;
  },
});

/**
 * Everything the caller could borrow. Their own tools are left out, since those
 * have their own page (`listMine`). `today` is the viewer's date, for display only.
 */
export const list = userQuery({
  args: { category: v.optional(categoryValidator), today: v.string() },
  handler: async (ctx, args) => {
    assertDate(args.today);
    const { category } = args;
    const tools = category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", category))
          .order("desc")
          .take(BROWSE_LIMIT)
      : await ctx.db.query("tools").order("desc").take(BROWSE_LIMIT);

    const mine = await openRequests(ctx, ctx.user._id);
    return await Promise.all(
      tools
        .filter((tool) => tool.ownerId !== ctx.user._id)
        .map(async (tool) => {
          const owner = await ctx.db.get("users", tool.ownerId);
          return {
            _id: tool._id,
            name: tool.name,
            category: tool.category,
            condition: tool.condition,
            description: tool.description,
            ownerName: firstName(owner?.name),
            ownerTrusted: owner?.trustedLender ?? false,
            dailyPriceCents: tool.dailyPriceCents ?? 0,
            // Only whether offers are welcome. The minimum stays private.
            negotiable: tool.minDailyPriceCents !== undefined,
            myRequest: mine.get(tool._id) ?? null,
            ...describeAvailability(await openLoans(ctx, tool._id), args.today),
          };
        }),
    );
  },
});

export const listMine = userQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    assertDate(args.today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(MAX_TOOLS_PER_USER);
    return await Promise.all(
      tools.map(async (tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        dailyPriceCents: tool.dailyPriceCents ?? 0,
        negotiable: tool.minDailyPriceCents !== undefined,
        minDailyPriceCents: tool.minDailyPriceCents ?? null,
        ...describeAvailability(await openLoans(ctx, tool._id), args.today),
      })),
    );
  },
});

export const create = userMutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const fields = cleanFields(args);
    const owned = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.user._id))
      .take(MAX_TOOLS_PER_USER);
    if (owned.length === MAX_TOOLS_PER_USER) {
      throw appError(
        "RATE_LIMITED",
        `You can list up to ${MAX_TOOLS_PER_USER} tools.`,
      );
    }
    return await ctx.db.insert("tools", { ...fields, ownerId: ctx.user._id });
  },
});

/** Owners only. Admins can remove a listing but not rewrite it. */
export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const tool = await getTool(ctx, toolId);
    if (tool.ownerId !== ctx.user._id) {
      throw appError("FORBIDDEN", "You can only edit your own listings.");
    }
    await ctx.db.patch("tools", toolId, cleanFields(args));
    return null;
  },
});

/** Owners can delete their own listings; admins can remove any listing. */
export const remove = userMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const tool = await getTool(ctx, args.toolId);
    const isOwner = tool.ownerId === ctx.user._id;
    if (!isOwner && ctx.user.role !== "admin") {
      throw appError("FORBIDDEN", "You can only delete your own listings.");
    }
    // An admin may need to take down a bad listing right away. The open loan
    // keeps its own copy of the tool name, so it can still be returned.
    if (ctx.user.role !== "admin" && (await openLoans(ctx, tool._id)).length) {
      throw appError(
        "CONFLICT",
        "This tool has an approved loan. Mark it as returned first.",
      );
    }
    await declinePending(ctx, tool);
    await ctx.db.delete("tools", tool._id);
    return null;
  },
});

async function declinePending(ctx: UserMutationCtx, tool: Doc<"tools">) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_and_status", (q) =>
      q.eq("toolId", tool._id).eq("status", "pending"),
    )
    .collect();
  for (const loan of pending) {
    await transitionLoan(
      ctx,
      loan._id,
      { status: "declined" },
      "loan_declined",
    );
  }
}
