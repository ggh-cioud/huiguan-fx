import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
export const projectRoot = fileURLToPath(new URL("../", import.meta.url));
process.chdir(projectRoot);
process.env.WRANGLER_SEND_METRICS ??= "false";
process.env.WRANGLER_WRITE_LOGS ??= "false";
process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= "false";
process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV ??= "false";
for (const [key, folder] of [["WRANGLER_LOG_PATH", "logs"], ["WRANGLER_REGISTRY_PATH", "dev-registry"], ["MINIFLARE_REGISTRY_PATH", "registry"]]) {
  process.env[key] = path.resolve(projectRoot, ".wrangler", folder);
  mkdirSync(process.env[key], { recursive: true });
}