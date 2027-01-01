import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { passOf } from "~/access/guard";
import { keepProof, takeAttempt } from "~/access/session";
import { ACCESS_MODULE } from "~/modules/access";
import { pocketId } from "~/pocket-id";

/** The clocks of two servers are never exactly the same. */
const CLOCK_DIFFERENCE = 30_000;

const Query = z.record(z.string(), z.string());

const page = (words: string, script = "") =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Passkey</title>
<body style="font:14px/1.5 system-ui;color-scheme:light dark;margin:3rem auto;max-width:22rem"><p>${words}</p>${script}</html>`;

// The window that asked is not always reachable after the way through Pocket ID. A channel is.
const TELL = `<script>new BroadcastChannel("mze-access").postMessage("proved");close()</script>`;

/** What is wrong with the proof, or nothing when this person just used their passkey. */
async function check(req: MedusaRequest, userId: string): Promise<string | undefined> {
  const attempt = takeAttempt(req);
  const query = Query.safeParse(req.query).data;
  if (!pocketId || !attempt || !query) {
    return "This request is too old.";
  }

  const [visitor, [person]] = await Promise.all([
    pocketId.answer(query, attempt).catch(() => undefined),
    req.scope.resolve(ACCESS_MODULE).listAccessOperators({ user_id: userId }),
  ]);
  if (!visitor) {
    return "Pocket ID did not confirm the passkey.";
  }
  if (visitor.subject !== person?.pocket_id) {
    return "This passkey is from another person.";
  }
  return visitor.provedAt < attempt.startedAt - CLOCK_DIFFERENCE
    ? "Pocket ID did not ask for the passkey."
    : undefined;
}

/** Pocket ID sends the small window back here. A person reads the answer, so it is a page. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { who } = passOf(req);
  const problem = await check(req, who.id);
  if (problem) {
    res
      .status(403)
      .type("html")
      .send(page(`${problem} Nothing changed. Close this window and try again.`));
    return;
  }
  keepProof(req, who.id, Date.now());
  res.type("html").send(page("Done. You can close this window.", TELL));
}
