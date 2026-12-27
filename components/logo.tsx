import Link from "next/link";

export function Logo({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="font-display text-xl font-bold tracking-tight text-brand"
    >
      LendLoop
    </Link>
  );
}
