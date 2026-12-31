import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { createEmulator } from "emulate";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { Repository } from "./repository.ts";
import { StandIns } from "./stand-ins.ts";

/** Asks for Stripe in the way of its Node SDK. */
const ASK = `
  const https = require("node:https");
  https
    .request(
      {
        host: "api.stripe.com",
        port: "443",
        path: "/v1/payment_intents",
        method: "POST",
        agent: new https.Agent(),
        headers: {
          Authorization: "Bearer sk_test_stand_in",
          "Content-Type": "application/x-www-form-urlencoded",
        },
      },
      (response) => response.pipe(process.stdout),
    )
    .end("amount=1565&currency=eur");
`;

/** Sends an email in the way of the SDK of Resend, then reads what arrived. */
const SEND = `
  const url = process.env.RESEND_BASE_URL + "/emails";
  const headers = { Authorization: "Bearer re_stand_in", "Content-Type": "application/json" };
  const attachments = [{ content_id: "drop", content_type: "image/png", content: "aGk=", filename: "drop.png" }];
  const email = { from: "a@example.com", to: "b@example.com", subject: "Hi", html: '<img src="cid:drop">', attachments };
  fetch(url, { method: "POST", headers, body: JSON.stringify(email) })
    .then(() => fetch(url, { headers }))
    .then((response) => response.text())
    .then((text) => process.stdout.write(text));
`;

const standIn = (service: StandIns.Name) =>
  Effect.acquireRelease(
    Effect.promise(() => createEmulator({ service, port: 0 })),
    (emulator) => Effect.promise(() => emulator.close()),
  );

const run = (script: string, env: Readonly<Record<string, string>>) =>
  Effect.map(
    Effect.promise(() =>
      promisify(execFile)(process.execPath, ["-e", script], { env: { ...process.env, ...env } }),
    ),
    ({ stdout }) => stdout,
  );

it.layer(Repository.layer.pipe(Layer.provideMerge(NodeServices.layer)))("stand-ins", (it) => {
  it.effect("brings a request for Stripe to the stand-in", () =>
    Effect.gen(function* () {
      const { url } = yield* standIn("stripe");
      const env = yield* StandIns.environment(["stripe"]);

      expect(JSON.parse(yield* run(ASK, { ...env, STRIPE_STAND_IN: url }))).toMatchObject({
        object: "payment_intent",
        amount: 1565,
      });
    }),
  );

  it.effect("shows the pictures of an email in the inbox, also beside Stripe", () =>
    Effect.gen(function* () {
      const { url } = yield* standIn("resend");
      const env = yield* StandIns.environment(["stripe", "resend"]);

      expect(JSON.parse(yield* run(SEND, { ...env, RESEND_BASE_URL: url }))).toMatchObject({
        data: [{ html: '<img src="data:image/png;base64,aGk=">' }],
      });
    }),
  );
});
