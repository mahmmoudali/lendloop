"use client";

import { UserButton } from "@clerk/nextjs";
import {
  Authenticated,
  AuthLoading,
  Unauthenticated,
  useMutation,
  useQuery,
} from "convex/react";
import {
  Bell,
  Handshake,
  HandHelping,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Store,
  Toolbox,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { setSidebar, useSidebar } from "@/lib/stored-choice";
import { useNotifications } from "@/lib/use-notifications";
import { errorMessage } from "@/lib/use-submit";
import { EnterButton } from "./enter-button";
import { Logo } from "./logo";
import { NameForm } from "./name-form";
import { NotificationCards } from "./notification-cards";
import { Badge, CountBadge, EmptyState, Loading } from "./ui";

const LINKS = [
  { href: "/board", label: "All tools", short: "Tools", Icon: Store },
  {
    href: "/board/listings",
    label: "My listings",
    short: "Listings",
    Icon: Toolbox,
  },
  {
    href: "/board/requests",
    label: "Borrow Requests",
    short: "Borrow",
    Icon: HandHelping,
  },
  {
    href: "/board/incoming",
    label: "Lend Requests",
    short: "Lend",
    Icon: Handshake,
  },
];
const ADMIN_LINK = {
  href: "/board/admin",
  label: "Admin",
  short: "Admin",
  Icon: ShieldCheck,
};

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
  const me = useQuery(api.users.me);
  const ensureProfile = useMutation(api.users.ensure);
  const minimized = useSidebar() === "minimized";
  const [failure, setFailure] = useState<string | null>(null);

  // Creates the Convex profile on first sign-in, and keeps it current after.
  useEffect(() => {
    ensureProfile().catch((error) => setFailure(errorMessage(error)));
  }, [ensureProfile]);

  if (!me) {
    return failure ? (
      <main className="mx-auto max-w-md px-4 py-24">
        <EmptyState title="We couldn’t set up your profile">
          {failure}
        </EmptyState>
      </main>
    ) : (
      <Loading />
    );
  }

  if (me.needsName) return <NameForm />;

  return (
    <div
      className={`md:grid md:min-h-dvh ${minimized ? "md:grid-cols-[4.5rem_minmax(0,1fr)]" : "md:grid-cols-[15rem_minmax(0,1fr)]"}`}
    >
      <Navigation isAdmin={me.role === "admin"} minimized={minimized} />
      <div className="pb-24 md:pb-0">
        <TopBar name={me.name} trusted={me.trustedLender} />
        <main className="px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
      <NotificationCards />
    </div>
  );
}

/** A sidebar on wide screens, a bar at the bottom on phones. */
function Navigation({
  isAdmin,
  minimized,
}: {
  isAdmin: boolean;
  minimized: boolean;
}) {
  const pathname = usePathname();
  const notifications = useNotifications();
  const counts: Record<string, { count: number; meaning: string }> = {
    "/board/incoming": {
      count: lenderCount(notifications),
      meaning: "waiting for your answer",
    },
    "/board/requests": {
      count: notifications?.updates.length ?? 0,
      meaning: "new updates",
    },
  };
  const links = isAdmin ? [...LINKS, ADMIN_LINK] : LINKS;
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface md:sticky md:top-0 md:h-dvh md:border-t-0 md:border-r">
      <div
        className={`hidden h-16 items-center md:flex ${minimized ? "justify-center" : "justify-between pr-3 pl-6"}`}
      >
        {!minimized && <Logo href="/board" />}
        <SidebarToggle minimized={minimized} />
      </div>
      <nav aria-label="Main" className="flex md:mt-4 md:flex-col md:gap-1">
        {links.map(({ href, label, short, Icon }) => {
          const badge = counts[href];
          return (
            <Link
              key={href}
              href={href}
              title={minimized ? label : undefined}
              aria-current={pathname === href ? "page" : undefined}
              className="group relative flex min-w-0 flex-1 flex-col items-center gap-1 border-t-2 border-transparent py-2 text-xs text-muted hover:text-ink aria-[current=page]:border-brand aria-[current=page]:font-medium aria-[current=page]:text-brand-dark md:flex-none md:flex-row md:gap-3 md:border-t-0 md:border-l-4 md:px-4 md:py-1.5 md:text-sm"
            >
              <span className="grid h-8 w-12 shrink-0 place-items-center rounded-lg transition-colors group-hover:bg-brand-soft group-hover:text-brand-dark group-aria-[current=page]:bg-brand group-aria-[current=page]:text-white md:size-9 md:bg-tile">
                <Icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="md:hidden">{short}</span>
              <span
                className={minimized ? "hidden md:sr-only" : "hidden md:inline"}
              >
                {label}
              </span>
              {badge && badge.count > 0 && (
                <span
                  className={`absolute top-0.5 left-1/2 ml-3 ${minimized ? "md:-top-0.5 md:ml-1.5" : "md:static md:ml-auto"}`}
                >
                  <CountBadge count={badge.count} />
                  <span className="sr-only">{badge.meaning}</span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function SidebarToggle({ minimized }: { minimized: boolean }) {
  const label = minimized ? "Expand sidebar" : "Minimize sidebar";
  const Icon = minimized ? PanelLeftOpen : PanelLeftClose;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setSidebar(minimized ? "open" : "minimized")}
      className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted hover:bg-tile hover:text-ink"
    >
      <Icon className="size-5" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/** Requests to answer, plus returns to confirm. */
function lenderCount(notifications: ReturnType<typeof useNotifications>) {
  if (!notifications) return 0;
  return notifications.waiting.length + notifications.returns.length;
}

function TopBar({ name, trusted }: { name: string; trusted: boolean }) {
  const notifications = useNotifications();
  const waiting = lenderCount(notifications);
  const total = waiting + (notifications?.updates.length ?? 0);
  return (
    <header className="border-b border-line bg-surface">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <span className="md:hidden">
          <Logo href="/board" />
        </span>
        <p className="hidden text-sm text-muted md:block">
          Hi, {name.split(" ")[0]}
        </p>
        {trusted && <Badge tone="green">Trusted Lender</Badge>}
        <Link
          href={waiting > 0 ? "/board/incoming" : "/board/requests"}
          aria-label={
            total === 0 ? "No new notifications" : `${total} notifications`
          }
          className="relative ml-auto grid size-10 place-items-center rounded-full border border-line hover:border-muted"
        >
          <Bell className="size-5" aria-hidden />
          {total > 0 && (
            <span className="absolute top-2 right-2.5 size-2 rounded-full bg-brick" />
          )}
        </Link>
        <UserButton />
      </div>
    </header>
  );
}
