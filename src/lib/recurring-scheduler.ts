import "server-only";
import { runDueRecurringWeek } from "./recurring";

declare global {
  var __shoplyRecurringScheduler: NodeJS.Timeout | undefined;
}

function run(): void {
  try {
    const itemCount = runDueRecurringWeek();
    if (itemCount !== null) {
      console.info("Recurring shopping list run completed", { itemCount });
    }
  } catch (error) {
    console.error("Recurring shopping list run failed", error);
  }
}

export function startRecurringScheduler(): void {
  if (globalThis.__shoplyRecurringScheduler) return;
  run();
  globalThis.__shoplyRecurringScheduler = setInterval(run, 60_000);
  globalThis.__shoplyRecurringScheduler.unref();
}
