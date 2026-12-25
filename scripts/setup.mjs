// Creates the shared secrets and stores them where they are needed:
//   .env          read by docker compose and scripts/n8n-setup.mjs (gitignored)
//   Convex env    read by the backend
// Safe to run again: existing values in .env are kept.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const read = (file) =>
  existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const secret = () => randomBytes(32).toString("hex");

const app = read(".env.local");
if (!app.NEXT_PUBLIC_CONVEX_SITE_URL) {
  fail("No Convex deployment in .env.local yet. Run `npx convex dev` first.");
}
if (!app.CLERK_JWT_ISSUER_DOMAIN) {
  fail("Add CLERK_JWT_ISSUER_DOMAIN to .env.local first. See .env.example.");
}

// From inside the n8n container, the host is not "localhost".
const siteUrl = app.NEXT_PUBLIC_CONVEX_SITE_URL.replace(
  /\/\/(127\.0\.0\.1|localhost)/,
  "//host.docker.internal",
);

const stored = read(".env");
const env = {
  N8N_ENCRYPTION_KEY: secret(),
  CONVEX_TO_N8N_SECRET: secret(),
  N8N_TO_CONVEX_SECRET: secret(),
  N8N_LOAN_EVENTS_URL: "http://127.0.0.1:5678/webhook/lendloop-loan-events",
  GENERIC_TIMEZONE: "UTC",
  ...stored,
  CONVEX_SITE_URL: siteUrl,
};
writeFileSync(
  ".env",
  Object.entries(env)
    .map(([key, value]) => `${key}=${value}\n`)
    .join(""),
  { mode: 0o600 },
);
console.log("Wrote .env");

const convexEnv = {
  CLERK_JWT_ISSUER_DOMAIN: app.CLERK_JWT_ISSUER_DOMAIN,
  N8N_LOAN_EVENTS_URL: env.N8N_LOAN_EVENTS_URL,
  CONVEX_TO_N8N_SECRET: env.CONVEX_TO_N8N_SECRET,
  N8N_TO_CONVEX_SECRET: env.N8N_TO_CONVEX_SECRET,
};
for (const [name, value] of Object.entries(convexEnv)) {
  // Values go through stdin, so they never show up in a process list.
  const { status, stderr } = spawnSync(
    "npx",
    ["convex", "env", "set", name, "--force"],
    { input: value, encoding: "utf8" },
  );
  if (status !== 0) fail(`Could not set ${name} in Convex.\n${stderr}`);
  console.log(`Set ${name} in Convex`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
