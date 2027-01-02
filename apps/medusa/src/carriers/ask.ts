import { layer } from "@mze-store/carriers/server";
import { Effect, Layer, Option } from "effect";
import { FetchHttpClient } from "effect/http";
import { ENV } from "~/environment";
import { Known } from "~/parcels/known";
import type { Answer } from "./types";

/** The network, or the pretend companies. They load only when somebody asks for them. */
const network = Layer.unwrap(
  ENV.CARRIERS === "pretend"
    ? Effect.map(
        Effect.promise(() => import("@mze-store/carriers/pretend")),
        (pretend) => pretend.layer,
      )
    : Effect.succeed(FetchHttpClient.layer),
);

/** The code of every company, with a way to reach it. */
export const companies = layer.pipe(Layer.provide(network));

/** Asks a Carrier if it accepts an account. */
export const ask = (id: string, account: Readonly<Record<string, string>>): Promise<Answer> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const carrier = yield* Option.match(Known.find(id), {
        onNone: () => Effect.die(new Error(`The shop does not know the Carrier ${id}.`)),
        onSome: Effect.succeed,
      });
      const connection = yield* carrier.connect(account);
      yield* connection.check;
    }).pipe(
      Effect.as<Answer>({ _tag: "Accepted" }),
      Effect.catchTags({
        Refused: ({ said, about }) => Effect.succeed<Answer>({ _tag: "Refused", said, about }),
        NoAnswer: ({ why }) => Effect.succeed<Answer>({ _tag: "NoAnswer", why }),
      }),
      Effect.provide(companies),
    ),
  );
