import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { v1QueryKeys } from "../../api/v1/queries";

export function useNotificationRefresh(enabled: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const invalidate = () => void queryClient.invalidateQueries({ queryKey: v1QueryKeys.notificationsAll() });
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") invalidate();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "notifications:invalidate") invalidate();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const serviceWorker = navigator.serviceWorker;
    serviceWorker?.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [enabled, queryClient]);
}
