/**
 * For each request to a local service. A server closes an idle connection after five seconds, and on
 * a slow machine a request can go out in that same moment.
 */
export const ONE_USE = { connection: "close" } as const;

export type Answer = [status: number, body: string, headers?: Record<string, string>];

/**
 * Starts a local Emulate service, and answers each request in the way of the
 * real one. `intercept` sees a request first, and can answer in the place of Emulate.
 */
export async function standInFor(
  service: "resend" | "stripe",
  intercept: (path: string, body: string) => Answer | undefined,
) {
  const { createEmulator } = await import("emulate");
  const emulator = await createEmulator({ service, port: 0 });

  const answer = async (request: Request): Promise<Answer> => {
    const { pathname, search } = new URL(request.url);
    const body = await request.text();
    const own = intercept(pathname, body);
    if (own) {
      return own;
    }
    const headers = ["authorization", "content-type", "idempotency-key"].flatMap((name) => {
      const value = request.headers.get(name);
      return value === null ? [] : [[name, value] as const];
    });
    const response = await fetch(`${emulator.url}${pathname}${search}`, {
      method: request.method,
      headers: { ...Object.fromEntries(headers), ...ONE_USE },
      ...(request.method === "POST" && { body }),
    });

    return [response.status, await response.text(), { "Content-Type": "application/json" }];
  };

  return { url: emulator.url, answer, close: () => emulator.close() };
}
