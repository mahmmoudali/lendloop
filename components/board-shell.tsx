"use client";

import { UserButton } from "@clerk/nextjs";
import {
  Authenticated,
  AuthLoading,
  Unauthenticated,
  useMutation,
  useQuery,
} from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { EnterButton } from "./enter-button";
import { Logo } from "./logo";
import { EmptyState, Loading } from "./ui";

const LINKS = [
  { href: "/board", label: "All tools" },
  { href: "/board/listings", label: "My listings" },
  { href: "/board/requests", label: "My requests" },
  { href: "/board/incoming", label: "Incoming requests" },
];
const ADMIN_LINK = { href: "/board/admin", label: "Admin" };

export function BoardShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Loading />
      </AuthLoading>
      <Unauthenticated>
        <main className="mx-auto max-w-md px-4 py-24">
          <EmptyState title="You’re signed out">
            <p className="mb-5">Sign in to see the board.</p>
            <EnterButton />
          </EmptyState>
        </main>
      </Unauthenticated>
      <Authenticated>
        <SignedIn>{children}</SignedIn>
      </Authenticated>
    </>
  );
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const me = useQuery(api.users.me);
  const ensureProfile = useMutation(api.users.ensure);
  const [failed, setFailed] = useState(false);

  // Creates the Convex profile on first sign-in, and keeps it current after.
  useEffect(() => {
    ensureProfile().catch(() => setFailed(true));
  }, [ensureProfile]);

  if (!me) {
    return failed ? (
      <main className="mx-auto max-w-md px-4 py-24">
        <EmptyState title="We couldn’t set up your profile">
          Reload the page to try again. If it keeps happening, check that your
          account has an email address.
        </EmptyState>
      </main>
    ) : (
      <Loading />
    );
  }

  const links = me.role === "admin" ? [...LINKS, ADMIN_LINK] : LINKS;
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between">
            <Logo href="/board" />
            <UserButton />
          </div>
          <nav
            aria-label="Main"
            className="-mx-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:px-0"
          >
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className="border-b-2 border-transparent py-2.5 text-sm whitespace-nowrap text-muted hover:text-ink aria-[current=page]:border-pine aria-[current=page]:font-medium aria-[current=page]:text-ink"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}
