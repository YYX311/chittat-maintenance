export interface MaintenanceR2Bucket {
  put(key: string, bytes: ArrayBuffer, options: { httpMetadata: { contentType: string }, onlyIf: { etagDoesNotMatch: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
}

export interface PlatformBindings {
  hyperdrive?: { connectionString: string };
  r2?: MaintenanceR2Bucket;
  ai?: { run: (...args: never[]) => unknown };
}

// Vinext replaces this adapter with cloudflare/platform-bindings.ts.
export function platformBindings(): PlatformBindings {
  return {};
}
