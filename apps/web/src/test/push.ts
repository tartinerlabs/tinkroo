import type { Push } from "@web/lib/push";

/** Every alert sent, to look through. */
export const alerts: { to: string; push: Push }[] = [];

/** Stands in for lib/push. */
export function notify(userIds: (string | null | undefined)[], push: Push) {
  for (const to of userIds) if (to) alerts.push({ to, push });
}
