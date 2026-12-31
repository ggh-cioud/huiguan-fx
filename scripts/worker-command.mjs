import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import "./worker-env.mjs";
import { readDeployment, verifyBindings } from "./deployment.mjs";

const [action, ...args] = process.argv.slice(2);
const config = "dist/server/wrangler.json";
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const local = ["--local", "--persist-to", ".wrangler/state"];
const run = (...argv) => {
  const child = spawnSync(process.execPath, argv, { stdio: "inherit" });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
};

if (!["start", "deploy", "preview:deploy", "db:local", "db:remote"].includes(action)) {
  throw new Error("Unknown worker command");
}
const remote = action === "deploy" || action === "db:remote";
const target = readDeployment("cloudflare.local.json", remote);
if (remote) run("node_modules/vinext/dist/cli.js", "build");
if (!existsSync(config)) throw new Error("Run npm run build first.");
verifyBindings(JSON.parse(readFileSync(config, "utf8")), target);
if (action.endsWith("deploy")) {
  run(wrangler, "deploy", "--config", config, ...(remote ? [] : ["--dry-run"]));
} else {
  // The initial schema is idempotent. Never target a remote DB during local startup.
  run(wrangler, "d1", "execute", "DB", "--config", config, ...(remote ? ["--remote"] : local),
    "--file", "drizzle/0000_ancient_satana.sql");
  if (action === "start") {
    if (existsSync(".env.local") && !args.some(arg => arg === "--env-file" || arg.startsWith("--env-file="))) {
      args.push("--env-file", resolve(".env.local"));
    }
    // Wrangler also gates explicit --env-file arguments behind this switch.
    // Opt in only for the user's local preview, never for builds or CI fixtures.
    if (args.some(arg => arg === "--env-file" || arg.startsWith("--env-file="))) {
      process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "true";
    }
    run(wrangler, "dev", "--config", config, ...local, "--ip", "127.0.0.1", "--inspector-port", "0", ...args);
  }
}
