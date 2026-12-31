type Answer = [status: number, body: string, headers?: Record<string, string>];

/**
 * Puts a local Emulate service in the place of a real one. Nock brings each
 * request to it, because the clients inside Medusa always call the real host.
 * Any other request to the internet fails.
 *
 * `intercept` sees a request first, and can answer in the place of Emulate.
 */
export async function standInFor(
  service: "resend" | "stripe",
  intercept: (path: string, body: string) => Answer | undefined,
) {
  const { default: nock } = await import("nock");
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
      return value === null ? [] : [[name, value] as [string, string]];
    });
    const response = await fetch(`${emulator.url}${pathname}${search}`, {
      method: request.method,
      headers,
      ...(request.method === "POST" && { body }),
    });

    return [response.status, await response.text(), { "Content-Type": "application/json" }];
  };

  if (!nock.isActive()) {
    nock.activate();
  }
  nock.disableNetConnect();
  nock.enableNetConnect(/^(127\.0\.0\.1|localhost)(:\d+)?$/);
  const host = nock(`https://api.${service}.com`).persist();
  host.get(/^\//).reply(answer);
  host.post(/^\//).reply(answer);

  return {
    url: emulator.url,
    stop: async () => {
      nock.cleanAll();
      nock.enableNetConnect();
      // Each suite loads a nock of its own, which wraps the network of the whole
      // process. One that stays keeps its suite in memory, with all of Medusa.
      nock.restore();
      await emulator.close();
    },
  };
}
