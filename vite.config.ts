import vinext from "vinext";
import { defineConfig } from "vite";
import { readDeployment } from "./scripts/deployment.mjs";
import "./scripts/worker-env.mjs";

export default defineConfig(async () => {
  const deployment = readDeployment();
  const { cloudflare } = await import("@cloudflare/vite-plugin");
  return {
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: {
          name: deployment.workerName,
          main: "vinext/server/fetch-handler",
          compatibility_date: "2026-05-15",
          compatibility_flags: ["nodejs_compat"],
          workers_dev: true,
          preview_urls: false,
          ...(deployment.customHostname ? {
            routes: [{ pattern: deployment.customHostname, custom_domain: true }],
          } : {}),
          d1_databases: [{
            binding: "DB", database_name: deployment.databaseName,
            database_id: deployment.databaseId,
          }],
        },
      }),
    ],
  };
});
