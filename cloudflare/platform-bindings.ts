import { env } from "cloudflare:workers";
import type { MaintenanceR2Bucket, PlatformBindings } from "../lib/platform-bindings";

export function platformBindings(): PlatformBindings {
  return {
    hyperdrive: env.HYPERDRIVE,
    r2: (env as typeof env & { PRIVATE_ASSETS?: MaintenanceR2Bucket }).PRIVATE_ASSETS,
    ai: env.AI,
  };
}
