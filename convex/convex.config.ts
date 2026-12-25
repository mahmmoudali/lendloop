import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared variables are validated at deploy time, so a missing secret fails
// the deploy instead of silently disabling signature checks at runtime.
const app = defineApp({
  env: {
    /** Clerk Frontend API URL. Convex only accepts JWTs from this issuer. */
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    /** Production URL of the "Request notification" webhook in n8n. */
    N8N_LOAN_EVENTS_URL: v.string(),
    /** Signs calls Convex makes to n8n. */
    CONVEX_TO_N8N_SECRET: v.string(),
    /** Verifies calls n8n makes to Convex. A separate key per direction. */
    N8N_TO_CONVEX_SECRET: v.string(),
  },
});

export default app;
