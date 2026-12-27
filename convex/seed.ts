import { internalMutation } from "./_generated/server";
import type { Category, Condition } from "./validators";

const TOOLS: [string, Category, Condition, string][] = [
  ["Impact driver", "power_tools", "like_new", "Compact 18V driver with two batteries."],
  ["Circular saw", "power_tools", "good", "Cuts up to 65 mm. Spare blade included."],
  ["Orbital sander", "power_tools", "good", "Comes with a pack of mixed sandpaper."],
  ["Jigsaw", "power_tools", "fair", "Good for curves. Wood and metal blades."],
  ["Socket set", "hand_tools", "like_new", "94 pieces in a case, nothing missing."],
  ["Spirit level", "hand_tools", "good", "120 cm, aluminium."],
  ["Pipe wrench", "hand_tools", "well_used", "Heavy and scratched, but grips well."],
  ["Tile cutter", "hand_tools", "good", "Manual cutter for tiles up to 60 cm."],
  ["Lawn mower", "garden", "good", "Electric, 38 cm cut. Folds flat."],
  ["Leaf blower", "garden", "fair", "Loud but strong. Please use after 9am."],
  ["Pruning shears", "garden", "like_new", "Freshly sharpened."],
  ["Wheelbarrow", "garden", "well_used", "Solid tyre, so it never goes flat."],
  ["Stand mixer", "kitchen", "like_new", "With dough hook, whisk and paddle."],
  ["Pasta machine", "kitchen", "good", "Hand crank, seven thickness settings."],
  ["Ice cream maker", "kitchen", "good", "Freeze the bowl the night before."],
  ["Camping stove", "camping", "good", "Two burners. Gas not included."],
  ["Sleeping bag", "camping", "like_new", "Comfortable down to 5 degrees."],
  ["Cool box", "camping", "fair", "32 litres. Keeps ice for about a day."],
  ["Carpet cleaner", "cleaning", "good", "Works on sofas and car seats too."],
  ["Folding ladder", "other", "good", "Reaches 4 metres, fits in a car."],
];

/** A random whole number of steps between min and max. */
const pick = (min: number, max: number) =>
  min + Math.floor(Math.random() * (max - min + 1));

/**
 * Fills the board with sample listings for development, shared out between
 * the accounts that exist. Internal, so only someone with deployment access
 * can run it. Running it again adds nothing twice.
 *
 *   npx convex run seed:tools
 */
export const tools = internalMutation({
  args: {},
  handler: async (ctx) => {
    const owners = await ctx.db.query("users").take(10);
    if (owners.length === 0) throw new Error("Sign in to the app once first.");
    const listed = await ctx.db.query("tools").take(500);
    const names = new Set(listed.map((tool) => tool.name));

    let added = 0;
    for (const [index, sample] of TOOLS.entries()) {
      const [name, category, condition, description] = sample;
      if (names.has(name)) continue;
      // $2.00 to $25.00 in steps of 50 cents.
      const dailyPriceCents = pick(4, 50) * 50;
      await ctx.db.insert("tools", {
        ownerId: owners[index % owners.length]._id,
        name,
        category,
        condition,
        description,
        dailyPriceCents,
        // About half are open to offers, from 60 to 80 percent of the price.
        ...(Math.random() < 0.5 && {
          minDailyPriceCents: Math.round((dailyPriceCents * pick(60, 80)) / 100),
        }),
      });
      added++;
    }
    return { added };
  },
});
