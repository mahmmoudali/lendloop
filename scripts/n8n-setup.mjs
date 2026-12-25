// Loads the workflows and their credentials into the running n8n container,
// then publishes them. Safe to run again: everything has a fixed id.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const WORKFLOW_DIR = "n8n/workflows";
const env = parseEnv(readFileSync(".env", "utf8"));

const credentials = [
  {
    id: "lendloopFromConvex",
    name: "LendLoop Convex to n8n",
    type: "crypto",
    data: { hmacSecret: env.CONVEX_TO_N8N_SECRET },
  },
  {
    id: "lendloopToConvex",
    name: "LendLoop n8n to Convex",
    type: "crypto",
    data: { hmacSecret: env.N8N_TO_CONVEX_SECRET },
  },
  {
    id: "lendloopSmtp0001",
    name: "LendLoop SMTP",
    type: "smtp",
    data: {
      host: env.SMTP_HOST ?? "mailpit",
      port: Number(env.SMTP_PORT ?? 1025),
      user: env.SMTP_USER ?? "",
      password: env.SMTP_PASSWORD ?? "",
      secure: env.SMTP_SECURE === "true",
      disableStartTls: !env.SMTP_HOST,
    },
  },
];

const workflows = readdirSync(WORKFLOW_DIR)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(`${WORKFLOW_DIR}/${file}`, "utf8")));

for (const workflow of workflows) {
  for (const node of workflow.nodes) {
    for (const field of node.parameters.assignments?.assignments ?? []) {
      if (field.name === "convexSiteUrl") field.value = env.CONVEX_SITE_URL;
    }
  }
}

importInto("credentials", credentials);
importInto("workflow", workflows);
// A workflow can only be published after the ones it calls.
const calls = (workflow) =>
  workflow.nodes.filter((node) => node.type.endsWith(".executeWorkflow"));
for (const workflow of workflows.sort(
  (a, b) => calls(a).length - calls(b).length,
)) {
  inContainer(`n8n publish:workflow --id=${workflow.id}`);
  console.log(`Published ${workflow.name}`);
}
compose(["restart", "n8n"]);
compose(["up", "--detach", "--wait", "n8n"]);
console.log("n8n is ready at http://localhost:5678");

/** Pipes JSON through stdin; the plain-text file lives only for the import. */
function importInto(kind, data) {
  inContainer(
    `umask 077; f=$(mktemp); trap 'rm -f "$f"' EXIT; cat > "$f"; n8n import:${kind} --input="$f"`,
    JSON.stringify(data),
  );
  console.log(`Imported ${data.length} ${kind}`);
}

function inContainer(command, input) {
  return compose(["exec", "-T", "n8n", "sh", "-c", command], input);
}

function compose(args, input) {
  const result = spawnSync("docker", ["compose", ...args], {
    input,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    console.error(result.stdout, result.stderr);
    process.exit(1);
  }
  return result.stdout;
}
