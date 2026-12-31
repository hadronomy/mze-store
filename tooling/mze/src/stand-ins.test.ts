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

it.effect("brings a request for Stripe to the stand-in", () =>
  Effect.gen(function* () {
    const stripe = yield* Effect.acquireRelease(
      Effect.promise(() => createEmulator({ service: "stripe", port: 0 })),
      (emulator) => Effect.promise(() => emulator.close()),
    );
    const env = yield* StandIns.environment(["stripe"]);
    const { stdout } = yield* Effect.promise(() =>
      promisify(execFile)(process.execPath, ["-e", ASK], {
        env: { ...process.env, ...env, STRIPE_STAND_IN: stripe.url },
      }),
    );

    expect(JSON.parse(stdout)).toMatchObject({ object: "payment_intent", amount: 1565 });
  }).pipe(Effect.provide(Repository.layer.pipe(Layer.provideMerge(NodeServices.layer)))),
);
