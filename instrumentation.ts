export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startRecurringScheduler } = await import("./src/lib/recurring-scheduler");
  startRecurringScheduler();
}
