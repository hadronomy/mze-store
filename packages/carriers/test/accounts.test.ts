import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Effect, Layer, Result } from "effect";
import type { Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";
import * as Account from "~/account";
import type { AnyCarrier, Provider } from "~/carrier";
import { Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "~/known/index";
import * as Pretend from "~/pretend/index";
import * as Server from "~/server/index";

const accounts = {
  "correos-express": { user: "w001", password: "p", customer: "12345", sender: "123456789" },
  correos: {
    identityId: "id",
    identitySecret: "s",
    developerId: "id",
    developerSecret: "s",
    contract: "1",
    customer: "2",
    labeller: "XXXX",
  },
  seur: { clientId: "c", clientSecret: "s", user: "u", password: "p", vat: "B1", customer: "9" },
  gls: { key: "k" },
  mrw: { user: "u", password: "p", franchise: "02100", customer: "1234" },
  "ctt-express": { clientId: "c", clientSecret: "s", centre: "1" },
};

const pretend = Server.layer.pipe(Layer.provide(Pretend.layer));

type Id = keyof typeof accounts;

const check = (
  carrier: AnyCarrier<Provider<Id>> & { readonly id: Id },
  changes: Account.Given = {},
) =>
  carrier
    .connect({ ...accounts[carrier.id], ...changes })
    .pipe(Effect.flatMap((connection) => connection.check));

describe("the account of the shop", () => {
  it.effect.each([CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress])(
    "$title accepts a right one",
    (carrier) => check(carrier).pipe(Effect.provide(pretend)),
  );

  it.effect.each([
    [CorreosExpress, { password: "wrong" }, ["user", "password"]],
    [Correos, { identitySecret: "wrong" }, ["identityId", "identitySecret"]],
    [Correos, { identityId: "sleeping" }, ["identityId", "identitySecret"]],
    [Correos, { developerSecret: "wrong" }, ["developerId", "developerSecret"]],
    [Seur, { clientSecret: "wrong" }, ["clientId", "clientSecret"]],
    [Seur, { password: "wrong" }, ["user", "password"]],
    [Gls, { key: "wrong" }, ["key"]],
    [Mrw, { password: "wrong" }, ["user", "password"]],
    [CttExpress, { clientSecret: "wrong" }, ["clientId", "clientSecret"]],
  ] as const)("says which fields the company does not accept", ([carrier, changes, about]) =>
    Effect.gen(function* () {
      const refused = yield* Effect.flip(check(carrier, changes));

      expect(refused).toMatchObject({ _tag: "Refused", about });
    }).pipe(Effect.provide(pretend)),
  );

  it.effect.each([CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress])(
    "does not blame the account when $title is away",
    (carrier) =>
      Effect.gen(function* () {
        const [secret = ""] = Object.entries<Account.Field>(carrier.account).flatMap(
          ([name, { isSecret }]) => (isSecret ? [name] : []),
        );
        const error = yield* Effect.flip(check(carrier, { [secret]: "away" }));

        expect(error._tag).toBe("NoAnswer");
      }).pipe(Effect.provide(pretend)),
  );

  it.effect("does not ask with an empty field", () =>
    Effect.gen(function* () {
      const refused = yield* Effect.flip(check(Gls, { key: "  " }));

      expect(refused).toMatchObject({ _tag: "Refused", about: ["key"] });
    }).pipe(Effect.provide(pretend)),
  );
});

describe("what goes out", () => {
  /** Answers all with a 200 and no meaning, and keeps what it saw. */
  const spy = () => {
    const seen: Array<HttpClientRequest.HttpClientRequest> = [];
    const client = HttpClient.make((request) => {
      seen.push(request);

      return Effect.succeed(HttpClientResponse.fromWeb(request, new Response("<html></html>")));
    });

    return {
      seen,
      layer: Layer.provide(Server.layer, Layer.succeed(HttpClient.HttpClient, client)),
    };
  };

  it.effect("writes a password with signs of XML in it", () =>
    Effect.gen(function* () {
      const { seen, layer } = spy();
      const error = yield* Effect.flip(
        check(Mrw, { password: "a<b&c" }).pipe(Effect.provide(layer)),
      );
      const [sent] = seen;

      expect(error).toMatchObject({ _tag: "NoAnswer" });
      expect(
        sent?.body._tag === "Uint8Array" && new TextDecoder().decode(sent.body.body),
      ).toContain("<login>u</login><pass>a&lt;b&amp;c</pass><codigoIdioma>3082</codigoIdioma>");
    }),
  );

  it.effect.each([CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress])(
    "never sends the account to $title without TLS",
    (carrier) =>
      Effect.gen(function* () {
        const { seen, layer } = spy();
        yield* Effect.ignore(check(carrier).pipe(Effect.provide(layer)));

        expect(seen.map(({ url }) => new URL(url).protocol)).toEqual(["https:"]);
      }),
  );

  it("asks Correos for a Parcel that nobody can have, and that has the format of one", () => {
    expect(Result.isSuccess(Correos.read("PK00009800000000135500L"))).toBe(true);
  });
});

describe("the fields", () => {
  it("say what is wrong, by name", () => {
    expect(Account.mistakes(CorreosExpress.account, { user: " w001 ", customer: "123" })).toEqual({
      password: "It is empty.",
      customer: "It has 5 letters or digits.",
      sender: "It is empty.",
    });
  });

  it("keep a secret closed", () => {
    expectTypeOf<Account.Type<typeof Gls.account>["key"]>().toEqualTypeOf<Redacted.Redacted>();
    expectTypeOf<Account.Type<typeof Seur.account>["user"]>().toEqualTypeOf<string>();
  });
});
