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

export async function startResend() {
  let failures = 0;
  const resend = await standInFor("resend", () => {
    if (failures === 0) {
      return undefined;
    }
    failures -= 1;

    return [500, JSON.stringify({ name: "internal_server_error", message: "Resend is down." })];
  });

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

    stop: resend.stop,
  };
}
