import { useEffect, useRef } from "react";

const TAB_STOPS = "a[href], button, input, select, textarea, summary, [tabindex]";

export function useDrawerFocus(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const previousFocus = document.activeElement;
    const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>(TAB_STOPS)).filter(
      (node) => node.tabIndex >= 0 && !node.matches(":disabled") &&
        !node.closest("[inert], [hidden]") && node.getClientRects().length > 0,
    );
    const focusFirst = () => (focusable()[0] ?? panel).focus({ preventScroll: true });
    focusFirst();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      } else if (event.key === "Tab") {
        const stops = focusable();
        const first = stops[0] ?? panel;
        const last = stops.at(-1) ?? panel;
        const active = document.activeElement;
        if (!panel.contains(active) || active === panel || active === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus({ preventScroll: true });
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previousFocus instanceof HTMLElement || previousFocus instanceof SVGElement) {
        if (previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return panelRef;
}
