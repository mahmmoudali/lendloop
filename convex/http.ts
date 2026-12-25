import { validate } from "convex-helpers/validators";
import { httpRouter } from "convex/server";
import { v, type Infer, type Validator } from "convex/values";
import { internal } from "./_generated/api";
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { verifySignature } from "./lib/signing";

const MAX_BODY_CHARS = 10_000;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/**
 * Wraps a route n8n may call. The signature is checked over the raw body
 * before anything is parsed. A bad request gets a 4xx, which n8n should not
 * retry; an unexpected failure becomes a 500, which it should.
 */
function signedRoute<V extends Validator<unknown, "required", string>>(
  purpose: string,
  schema: V,
  handler: (ctx: ActionCtx, body: Infer<V>) => Promise<unknown>,
) {
  return httpAction(async (ctx, request) => {
    const raw = await request.text();
    if (raw.length > MAX_BODY_CHARS) return json(413, { error: "Too large" });
    const valid = await verifySignature(
      env.N8N_TO_CONVEX_SECRET,
      purpose,
      raw,
      request.headers,
    );
    if (!valid) return json(401, { error: "Invalid signature" });

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(400, { error: "Invalid JSON" });
    }
    if (!validate(schema, body)) return json(400, { error: "Invalid body" });

    try {
      return json(200, await handler(ctx, body as Infer<V>));
    } catch (error) {
      console.error(`Automation route "${purpose}" failed`, error);
      return json(500, { error: "Internal error" });
    }
  });
}

const http = httpRouter();

// POST rather than GET: it also creates today's reminder events.
http.route({
  path: "/automation/overdue-loans",
  method: "POST",
  handler: signedRoute("overdue-loans", v.object({}), (ctx) =>
    ctx.runMutation(internal.automation.startReminderRun, {}),
  ),
});

http.route({
  path: "/automation/event-claim",
  method: "POST",
  handler: signedRoute(
    "event-claim",
    v.object({ eventId: v.string(), executionId: v.string() }),
    (ctx, body) => ctx.runMutation(internal.automation.claim, body),
  ),
});

http.route({
  path: "/automation/event-result",
  method: "POST",
  handler: signedRoute(
    "event-result",
    v.object({
      eventId: v.string(),
      executionId: v.string(),
      outcome: v.union(v.literal("sent"), v.literal("failed")),
      error: v.optional(v.string()),
    }),
    (ctx, body) => ctx.runMutation(internal.automation.recordResult, body),
  ),
});

http.route({
  path: "/automation/workflow-error",
  method: "POST",
  handler: signedRoute(
    "workflow-error",
    v.object({
      executionId: v.string(),
      workflowName: v.string(),
      nodeName: v.string(),
      message: v.string(),
    }),
    (ctx, body) =>
      ctx.runMutation(internal.automation.recordWorkflowError, body),
  ),
});

export default http;
