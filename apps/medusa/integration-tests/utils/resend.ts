import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";
import { z } from "@medusajs/framework/zod";
import { standInFor } from "./stand-in";

const Inbox = z.object({
  data: z.array(
    z.object({
      from: z.string(),
      to: z.array(z.string()),
      subject: z.string(),
      html: z.string(),
      text: z.string(),
    }),
  ),
});

const Sent = z.object({
  to: z.string(),
  attachments: z.array(z.object({ filename: z.string(), content: z.base64() })),
});

const BASE_URL = process.env["RESEND_BASE_URL"] ?? "";

/** Listens where the client of Medusa sends the emails. See integration-tests/setup.js. */
export async function startResend() {
  let failures = 0;
  const sent: Array<z.infer<typeof Sent>> = [];
  const resend = await standInFor("resend", (path, body) => {
    // Emulate drops the attachments, so the test keeps them.
    if (path === "/emails" && body) {
      sent.push(Sent.parse(JSON.parse(body)));
    }
    if (failures === 0) {
      return undefined;
    }
    failures -= 1;

    return [500, JSON.stringify({ name: "internal_server_error", message: "Resend is down." })];
  });
  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const { method = "GET", headers, url = "" } = request;
    const [status, body, answered] = await resend.answer(
      new Request(`${BASE_URL}${url}`, {
        method,
        headers: Object.entries(headers).map(([name, value]) => [name, String(value)]),
        ...(method === "POST" && { body: await text(request) }),
      }),
    );
    response.writeHead(status, answered).end(body);
  };
  const server = createServer((request, response) => {
    void answer(request, response);
  }).listen(Number(new URL(BASE_URL).port), "127.0.0.1");
  await once(server, "listening");

  return {
    failNext: (times: number) => {
      failures = times;
    },

    /** Every email that arrived for one address. */
    inboxOf: async (address: string) => {
      const response = await fetch(`${resend.url}/emails`, {
        headers: { Authorization: "Bearer re_integration" },
      });
      const { data } = Inbox.parse(await response.json());

      return data.filter(({ to }) => to.includes(address));
    },

    /** The names of the files inside the emails to one address. */
    filesFor: (address: string) =>
      sent
        .flatMap(({ to, attachments }) => (to === address ? attachments : []))
        .map(({ filename }) => filename),

    stop: async () => {
      server.close();
      server.closeAllConnections();
      await resend.close();
    },
  };
}
