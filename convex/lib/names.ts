/** Neighbors see first names only. */
export function firstName(name: string | undefined) {
  return name?.trim().split(/\s+/)[0] || "Neighbor";
}

/** Enough to tell two people apart without showing the address. */
export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain ?? ""}`;
}
