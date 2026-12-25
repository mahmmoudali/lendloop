import { fetchQuery } from "convex/nextjs";
import { connection } from "next/server";
import { Suspense } from "react";
import { EnterButton } from "@/components/enter-button";
import { Logo } from "@/components/logo";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS } from "@/lib/labels";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <header className="py-5">
        <Logo href="/" />
      </header>
      <main className="pb-20">
        <section className="py-12 sm:py-20">
          <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-6xl">
            Borrow what you need. Lend what you don’t.
          </h1>
          <p className="mt-5 mb-8 max-w-lg text-lg text-muted">
            LendLoop is a tool board for your neighborhood. Find a drill for
            Saturday, or put yours to use while it sits in the garage.
          </p>
          <EnterButton />
        </section>
        <section aria-labelledby="available">
          <h2 id="available" className="mb-4 text-xl font-semibold">
            Available right now
          </h2>
          <Suspense
            fallback={<p className="text-sm text-muted">Loading tools…</p>}
          >
            <AvailableTools />
          </Suspense>
        </section>
      </main>
    </div>
  );
}

async function AvailableTools() {
  await connection();
  const today = new Date().toISOString().slice(0, 10);
  const tools = await fetchQuery(api.tools.listPublic, { today });
  if (tools.length === 0) {
    return (
      <p className="text-sm text-muted">
        Nothing is free today. Sign in to list the first tool.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line border-y border-line">
      {tools.map((tool, index) => (
        // The public query returns no ids, and this list never reorders.
        <li
          key={index}
          className="flex items-baseline justify-between gap-4 py-3"
        >
          <span className="min-w-0 font-medium wrap-anywhere">{tool.name}</span>
          <span className="shrink-0 text-sm text-muted">
            {CATEGORY_LABELS[tool.category]}
          </span>
        </li>
      ))}
    </ul>
  );
}
