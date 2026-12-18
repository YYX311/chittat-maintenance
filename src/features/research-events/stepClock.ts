// Only aggregate intervals are sent. No input values, keystrokes or pointer positions.
export const ACTIVE_WINDOW_MS = 30_000;

export function createStepClock(start: number, visible: boolean) {
  let last = start;
  let deadline = visible ? start + ACTIVE_WINDOW_MS : start;
  let active = 0, idle = 0, hidden = 0;
  function tick(now: number) {
    if (now <= last) return;
    if (!visible) hidden += now - last;
    else {
      const credited = Math.max(0, Math.min(deadline, now) - last);
      active += credited;
      idle += now - last - credited;
    }
    last = now;
  }
  return {
    interact(now: number) {
      tick(now);
      if (visible) deadline = last + ACTIVE_WINDOW_MS;
    },
    visibility(now: number, next: boolean) {
      tick(now);
      visible = next;
      // Switching tabs alone is not evidence of editing.
      deadline = last;
    },
    drain(now: number) {
      tick(now);
      if (active + idle + hidden < 1000) return null;
      const sample = { active, idle, hidden };
      active = idle = hidden = 0;
      return sample;
    },
  };
}
