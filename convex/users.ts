import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { appError } from "./lib/errors";
import { findCurrentUser } from "./lib/functions";
import { roleValidator } from "./validators";

/** The signed-in user's own profile, or null before `ensure` has run. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await findCurrentUser(ctx);
    if (!user) return null;
    return {
      name: user.name,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

/**
 * Creates or refreshes the caller's profile from their verified JWT. New
 * accounts always start as "user"; nothing the client sends can change that.
 */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw appError("UNAUTHENTICATED", "Please sign in to continue.");
    }
    if (!identity.email) {
      throw appError(
        "INVALID",
        "Your sign-in token has no email address. Check that the Convex integration is active in Clerk.",
      );
    }
    // Notifications go to this address, so it has to be the caller's own.
    if (identity.emailVerified === false) {
      throw appError("FORBIDDEN", "Please verify your email address first.");
    }
    const profile = {
      name: identity.name?.trim() || identity.givenName?.trim() || "Neighbor",
      email: identity.email.toLowerCase(),
    };
    const existing = await findCurrentUser(ctx);
    if (!existing) {
      await ctx.db.insert("users", {
        ...profile,
        tokenIdentifier: identity.tokenIdentifier,
        role: "user",
        trustedLender: false,
      });
    } else if (
      existing.name !== profile.name ||
      existing.email !== profile.email
    ) {
      await ctx.db.patch("users", existing._id, profile);
    }
    return null;
  },
});

/**
 * Grants or revokes admin. Internal on purpose: it can only be run by someone
 * with deployment access, so there is no in-app path to escalate a role.
 *
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: roleValidator },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email.toLowerCase()))
      .unique();
    if (!user) {
      throw new Error("No user with that email. They must sign in once first.");
    }
    await ctx.db.patch("users", user._id, { role: args.role });
    return null;
  },
});
