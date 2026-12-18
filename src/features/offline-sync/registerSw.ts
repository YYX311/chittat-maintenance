export interface SwRegistrationResult {
  registered: boolean;
  scope: string | null;
  error: string | null;
}

/**
 * Safely registers the dual-build compatible PWA Service Worker (/sw.js)
 * in browser environments only. No-ops cleanly during SSR or Node tests.
 */
export async function registerServiceWorker(
  swPath = "/sw.js",
): Promise<SwRegistrationResult> {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return { registered: false, scope: null, error: null };
  }

  try {
    const registration = await navigator.serviceWorker.register(swPath, {
      scope: "/",
    });
    return {
      registered: true,
      scope: registration.scope ?? "/",
      error: null,
    };
  } catch (error) {
    return {
      registered: false,
      scope: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
