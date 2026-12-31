import { existsSync, readFileSync } from "node:fs";

// A stable, deliberately non-deployable ID lets Wrangler persist the local DB.
const localId = "00000000-0000-4000-8000-000000000000";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const fields = new Set(["databaseId", "databaseName", "workerName", "customHostname"]);

export function readDeployment(file = "cloudflare.local.json", remote = false) {
  // Keep this file out of client code. Secrets belong in Worker secrets only.
  if (!existsSync(file)) {
    if (remote) throw new Error("Create cloudflare.local.json with your D1 databaseId before deploying.");
    return { workerName: "huiguan-fx", databaseName: "huiguan-fx-cache", databaseId: localId };
  }
  let config;
  try {
    config = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Cannot read cloudflare.local.json as JSON.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(k => !fields.has(k) || typeof config[k] !== "string")) {
    throw new Error("Unexpected deployment settings. See cloudflare.example.json. Never store secrets here.");
  }
  const { workerName = "huiguan-fx", databaseName = "huiguan-fx-cache", databaseId, customHostname } = config;
  if (!uuid.test(databaseId) || databaseId === localId || !/[1-9a-f]/i.test(databaseId)) {
    throw new Error("Set databaseId to your D1 UUID in cloudflare.local.json.");
  }
  if (!dnsLabel.test(workerName) || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(databaseName)) {
    throw new Error("Check workerName and databaseName in cloudflare.local.json.");
  }
  if (customHostname !== undefined &&
      (customHostname.length > 253 || !customHostname.includes(".") ||
       !customHostname.split(".").every(label => dnsLabel.test(label)) || /\.\d+$/.test(customHostname))) {
    throw new Error("customHostname must be a single lowercase DNS name without a scheme, path or wildcard.");
  }
  return { workerName, databaseName, databaseId, customHostname };
}

// Never deploy a stale build from a different account or hostname.
export function verifyBindings(build, target) {
  const db = build.d1_databases?.[0];
  const routes = build.routes ?? [];
  if (build.name !== target.workerName || build.d1_databases?.length !== 1 ||
      db.binding !== "DB" || db.database_id !== target.databaseId || db.database_name !== target.databaseName ||
      build.route || (target.customHostname
        ? routes.length !== 1 || routes[0].pattern !== target.customHostname || routes[0].custom_domain !== true
        : routes.length !== 0)) {
    throw new Error("Worker configuration changed. Check cloudflare.local.json and rebuild.");
  }
}
