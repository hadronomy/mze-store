import { Context, Effect, Layer, Runtime, Schema } from "effect";
import type { Scope } from "effect";
import { createEmulator } from "emulate";

import { Environment } from "./environment.ts";
import { help } from "./problem.ts";
import { Repository } from "./repository.ts";
import type { Application } from "./repository.ts";

export type Name = "google" | "resend" | "stripe";

/**
 * The ports are fixed, so the inbox keeps its address and another terminal can
 * find it. One Medusa runs on a computer at a time, and so does one stand-in.
 */
const ports = { stripe: 4242, resend: 4243, google: 4244 } as const satisfies Record<Name, number>;
const addressOf = (name: Name) => `http://localhost:${ports[name]}`;

export const titles = {
  google: "Google",
  resend: "Resend",
  stripe: "Stripe",
} as const satisfies Record<Name, string>;

/** Where a person reads the emails. */
export const INBOX = `${addressOf("resend")}/inbox`;

/** The stand-in of a service runs while this variable has no value. */
const keys = {
  google: "GOOGLE_CLIENT_ID",
  stripe: "STRIPE_API_KEY",
  resend: "RESEND_API_KEY",
} as const satisfies Record<Name, string>;
const names = ["stripe", "resend", "google"] as const satisfies ReadonlyArray<Name>;

/** One person for each answer of the joining rule in `packages/auth`. */
const seed = {
  google: {
    users: [
      { email: "marta.prueba@gmail.com", name: "Marta, with Gmail" },
      { email: "luis@florsol.example", name: "Luis, with Google Workspace", hd: "florsol.example" },
      { email: "nuria@example.com", name: "Nuria, with a mailbox outside Google", hd: "" },
    ],
  },
};

export class StandInNotStarted extends Schema.TaggedError<
  StandInNotStarted,
  { readonly brand: unique symbol }
>()("StandInNotStarted", { service: Schema.Literals(names), reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `The local ${titles[this.service]} did not start: ${this.reason}`;
  }
  override get [help]() {
    return `Another \`mze dev\` can have port ${ports[this.service]}. Stop it first.`;
  }
}

export class StandInNotRunning extends Schema.TaggedError<
  StandInNotRunning,
  { readonly brand: unique symbol }
>()("StandInNotRunning", { service: Schema.Literals(names) }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `The local ${titles[this.service]} does not run`;
  }
  override get [help]() {
    return "Start `bun run dev` in another terminal first.";
  }
}

export interface Interface {
  /** Runs one stand-in until the scope closes. It forgets everything then. */
  readonly start: (name: Name) => Effect.Effect<void, StandInNotStarted, Scope.Scope>;
  /** Succeeds while a stand-in answers, whichever process runs it. */
  readonly find: (name: Name) => Effect.Effect<void, StandInNotRunning>;
}

export class Service extends Context.Service<Service, Interface>()("mze/StandIns") {}

export const layer = Layer.succeed(
  Service,
  Service.of({
    start: Effect.fn("StandIns.start")((name) =>
      Effect.acquireRelease(
        Effect.tryPromise({
          try: () => createEmulator({ service: name, port: ports[name], seed }),
          catch: (error) => new StandInNotStarted({ service: name, reason: String(error) }),
        }),
        (emulator) => Effect.promise(() => emulator.close()),
      ),
    ),
    find: Effect.fn("StandIns.find")((name) =>
      Effect.tryPromise({
        try: (signal) => fetch(addressOf(name), { signal }),
        catch: () => new StandInNotRunning({ service: name }),
      }),
    ),
  }),
);

/** The services that an application uses, and that have no key of the developer. */
export const neededBy = (application: Application) =>
  Effect.map(Environment.inspect(application), (variables) =>
    names.filter((name) =>
      variables.some(
        (variable) =>
          variable.name === keys[name] && Environment.Source.guards.Unset(variable.source),
      ),
    ),
  );

/**
 * What an application needs to talk to the stand-ins. Node also loads a file for each
 * one into it first, for what no setting can do.
 */
export const environment = Effect.fnUntraced(function* (standIns: ReadonlyArray<Name>) {
  const repository = yield* Repository.Service;
  const values = {
    google: {
      GOOGLE_CLIENT_ID: "stand-in.apps.googleusercontent.com",
      // Varlock stops a page that contains a secret, so no other value may contain this one.
      GOOGLE_CLIENT_SECRET: "local-google-secret",
      GOOGLE_STAND_IN: addressOf("google"),
    },
    stripe: {
      STRIPE_API_KEY: "sk_test_stand_in",
      STRIPE_STAND_IN: addressOf("stripe"),
      STRIPE_WEBHOOK_SECRET: "whsec_stand_in",
    },
    resend: {
      EMAIL_FROM: "MIZONA ECOLÓGICA <pedidos@localhost>",
      RESEND_API_KEY: "re_stand_in",
      RESEND_BASE_URL: addressOf("resend"),
    },
  } satisfies Record<Name, Readonly<Record<string, string>>>;

  return {
    ...Object.fromEntries(standIns.flatMap((name) => Object.entries(values[name]))),
    ...(standIns.length > 0 && {
      NODE_OPTIONS: standIns
        .map((name) => `--import "${repository.resolve(`tooling/mze/stand-ins/${name}.mjs`)}"`)
        .join(" "),
    }),
  };
});

export * as StandIns from "./stand-ins.ts";
