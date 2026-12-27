/** Shown until someone without a name in Clerk has told us theirs. */
export const DEFAULT_NAME = "Neighbor";

/** Neighbors see first names only. */
export function firstName(name: string | undefined) {
  return name?.trim().split(/\s+/)[0] || DEFAULT_NAME;
}

/** Enough to tell two people apart without showing the address. */
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain ?? ""}`;
}
