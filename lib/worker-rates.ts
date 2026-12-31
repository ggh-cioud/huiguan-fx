import { env } from "cloudflare:workers";
import { getRequestExecutionContext } from "vinext/shims/request-context";
import { createSharedHourlySource } from "./shared-oxr";

// Resolve bindings inside the request. Never capture a request's DB handle,
// ExecutionContext or an unfinished I/O promise in module scope.
export function requestRates() {
  const ctx = getRequestExecutionContext();
  const appId = env.OPEN_EXCHANGE_RATES_APP_ID ?? process.env.OPEN_EXCHANGE_RATES_APP_ID ?? "";
  return createSharedHourlySource(env.DB, {
    appId: () => appId,
    waitUntil: ctx ? task => ctx.waitUntil(task) : undefined,
  });
}
