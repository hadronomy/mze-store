import { setTimeout } from "node:timers/promises";

/** Waits for work that Medusa does after it has answered. */
export async function until(isDone: () => Promise<boolean> | boolean): Promise<void> {
  const end = Date.now() + 30_000;
  while (!(await isDone())) {
    if (Date.now() > end) {
      throw new Error("Medusa did not do it in 30 seconds.");
    }
    await setTimeout(100);
  }
}
