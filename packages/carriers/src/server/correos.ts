import { Array, Effect, Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { Correos } from "~/known/correos";
import { fit } from "~/labels";
import type { Sheet } from "~/labels";
import { Declined, telephone } from "~/parcel";
import type { Parcel, Part, Sent } from "~/parcel";
import * as Ask from "./ask";
import * as Pdf from "./pdf";

const TOKEN = "https://apioauthcid.correos.es/Api/Authorize/Token";
const API = "https://api1.correos.es";

/** What CorreosID calls each API. A token is for one of them. */
const SCOPES = {
  "admissions/preregister/api/v1": "AP3",
  "support/labels/api/v1": "LBS",
  "support/trackpub/api/v2": "TPB",
} as const;
type Api = keyof typeof SCOPES;

/** It has the format of a number and belongs to nobody. */
const NOBODY = "PK00009800000000135500L";

const Token = Schema.Struct({ idToken: Schema.NonEmptyString });

const IDENTITY = ["identityId", "identitySecret"];
const DEVELOPER = ["developerId", "developerSecret"];
const CONTRACT = ["contract", "customer", "labeller"];

/** What the answer of CorreosID means. The two that start with 20 look like a yes, and are not. */
const no = (status: number): string | undefined => {
  switch (status) {
    case 203:
      return "CorreosID knows this pair, and Correos did not activate it yet. Ask your commercial contact.";
    case 206:
      return "You have terms to sign in CorreosID first.";
    case 400:
    case 401:
    case 403:
      return "CorreosID does not know this pair.";
    default:
      return undefined;
  }
};

const Mistake = Schema.Struct({ errorCode: Schema.Number, description: Schema.String });
type Mistake = typeof Mistake.Type;

const Mistakes = Ask.maybe(Schema.Array(Mistake));

/** “deliveryResponseType” of the API `preregister`. A mistake can be at the Parcel or at a box. */
const Registered = Schema.Struct({
  result: Schema.String,
  shipments: Schema.NonEmptyArray(
    Schema.Struct({
      shipmentCode: Ask.maybe(Schema.String),
      packages: Ask.maybe(
        Schema.Array(Schema.Struct({ packageCode: Ask.maybe(Schema.String), error: Mistakes })),
      ),
      error: Mistakes,
    }),
  ),
});

const Annulled = Schema.Struct({ message: Schema.String, errors: Mistakes });

const Printed = Schema.Struct({
  pdf: Ask.maybe(Schema.String),
  error: Ask.maybe(Schema.String),
});

/** “El envío ya está anulado”, and “ya ha sido marcado como pendiente de anulación”. */
const ALREADY_GONE: ReadonlySet<number> = new Set([7003, 7004]);

/** “Anexo VII. Códigos de error”, where a code is about a part that we send. */
const ABOUT: ReadonlyArray<readonly [Part, ReadonlySet<number>]> = [
  ["to.postalCode", new Set([1001, 1002, 1003, 1004])],
  ["to.address", new Set([1014, 1015, 1049])],
  ["to.city", new Set([1016, 1045])],
  ["to.phone", new Set([1026, 1027, 1032, 1053, 1054, 1055, 1058, 1083, 1084, 4073])],
  ["to.name", new Set([1008, 1034, 1080, 1081, 1082])],
  ["service", new Set([4004, 4005, 4067, 4070])],
  ["boxes", new Set([4006, 4007, 4008, 4009, 4069, 4071, 4074, 4075, 4076])],
];

const isAboutContract = ({ errorCode }: Mistake): boolean => errorCode >= 5000 && errorCode < 6000;

/** What the company means with its mistakes: the contract of the shop, or this Parcel. */
const because = (mistakes: Array.NonEmptyReadonlyArray<Mistake>): Refused | Declined => {
  const said = mistakes.map(({ description }) => description).join(" ");
  const codes = new Set(mistakes.map(({ errorCode }) => errorCode));

  return mistakes.every(isAboutContract)
    ? new Refused({ said, about: CONTRACT })
    : new Declined({
        said,
        about: ABOUT.flatMap(([part, about]) => (about.isDisjointFrom(codes) ? [] : [part])),
      });
};

/** “Modalidad de Envío” in “Anexo I”: to the door, and to the letter box for the thin one. */
const toTheDoor = (service: string): string => (service === "PAGXC" ? "BUUAOF" : "DOUAOF");

/** The longest name that it takes. A longer one is an error, and nobody can change their name. */
const NAME = 40;

const person = ({ name, address, city, postalCode, phone }: Parcel["to"]) => ({
  name: name.slice(0, NAME),
  address,
  locality: city,
  cp: postalCode,
  country: "ESP",
  contactPhone: telephone({ name, address, city, postalCode, phone }),
  language: "spa",
});

const MODES = { label: 2, a4: 1 } as const;

export const layer = Correos.toLayer(
  Effect.map(Ask.make, (ask) => (account) => {
    const token = Effect.fn("Correos.token")(function* (api: Api) {
      const asked = yield* HttpClientRequest.post(TOKEN).pipe(
        HttpClientRequest.setHeader("Accept-Language", "es-ES"),
        HttpClientRequest.bodyUrlParams({
          grant_type: "client_credentials",
          client_id: account.identityId,
          client_secret: Redacted.value(account.identitySecret),
          scope: SCOPES[api],
        }),
        ask,
      );
      const said = no(asked.status);
      if (said !== undefined) {
        return yield* new Refused({ said, about: IDENTITY });
      }

      return (yield* Ask.json(Token)(asked)).idToken;
    });

    const enter = (api: Api, request: HttpClientRequest.HttpClientRequest) =>
      Effect.flatMap(token(api), (idToken) =>
        request.pipe(
          HttpClientRequest.prependUrl(`${API}/${api}`),
          HttpClientRequest.bearerToken(idToken),
          HttpClientRequest.setHeaders({
            client_id: account.developerId,
            client_secret: Redacted.value(account.developerSecret),
          }),
          ask,
          Effect.filterOrFail(
            ({ status }) => status !== 401 && status !== 403,
            () =>
              new Refused({
                said: `Correos Developers does not know this pair, or the pair cannot use the API “${api.split("/")[1]}”.`,
                about: DEVELOPER,
              }),
          ),
        ),
      );

    const post = (api: Api, path: string, json: Schema.Json) =>
      enter(api, HttpClientRequest.post(path).pipe(HttpClientRequest.bodyJsonUnsafe(json)));

    return {
      // 404 is the good answer: Correos let us in, and nobody has this Parcel.
      check: Effect.asVoid(
        enter("support/trackpub/api/v2", HttpClientRequest.get(`/search/${NOBODY}`)),
      ),

      send: Effect.fn("Correos.send")(function* (parcel: Parcel) {
        const { result, shipments } = yield* Effect.flatMap(
          post("admissions/preregister/api/v1", "/delivery", {
            errorCodeLanguage: "spa",
            shipments: [
              {
                product: parcel.service,
                deliveryMethod: toTheDoor(parcel.service),
                packagesNumber: String(parcel.boxes.length),
                shipmentReference1: parcel.reference,
                contractNumber: account.contract,
                clientNumber: account.customer,
                labellerCode: account.labeller,
                packages: parcel.boxes.map((grams, index) => ({
                  packageId: String(index + 1),
                  packageWeightGrams: String(grams),
                  clientReference: parcel.reference,
                })),
                addressee: person(parcel.to),
                sender: person(parcel.from),
              },
            ],
          }),
          Ask.json(Registered),
        );
        const [{ shipmentCode, packages, error }] = shipments;
        const mistakes = [...(error ?? []), ...(packages ?? []).flatMap((box) => box.error ?? [])];
        if (Array.isReadonlyArrayNonEmpty(mistakes)) {
          return yield* because(mistakes);
        }
        const boxes = (packages ?? []).flatMap(({ packageCode }) => packageCode ?? []);
        if (result !== "1" || !shipmentCode || !Array.isReadonlyArrayNonEmpty(boxes)) {
          return yield* Ask.strange();
        }

        return { number: boxes[0], whole: shipmentCode, boxes };
      }),

      print: Effect.fn("Correos.print")(function* ({ boxes }: Sent, sheet: Sheet) {
        const { paper, place } = fit(Correos.labels, sheet);
        const { pdf, error } = yield* Effect.flatMap(
          post("support/labels/api/v1", "/labels/print", {
            documentationType: 1,
            print: {
              shipments: boxes,
              labelFormat: 2,
              labelPrintMode: MODES[paper],
              labelPrintInitialPosition: place + 1,
            },
          }),
          Ask.json(Printed),
        );
        if (error?.trim()) {
          return yield* new Declined({ said: error.trim(), about: [] });
        }

        return yield* Pdf.join(pdf ? [pdf] : []);
      }),

      cancel: Effect.fn("Correos.cancel")(function* ({ whole, boxes }: Sent) {
        const { errors } = yield* Effect.flatMap(
          boxes.length === 1
            ? post("admissions/preregister/api/v1", "/delivery/annulment", {
                errorCodeLanguage: "spa",
                packageCode: boxes[0],
              })
            : post("admissions/preregister/api/v1", "/delivery/annulment/expedition", {
                errorCodeLanguage: "spa",
                shipment: whole,
              }),
          Ask.json(Annulled),
        );
        const mistakes = (errors ?? []).filter(({ errorCode }) => !ALREADY_GONE.has(errorCode));
        if (Array.isReadonlyArrayNonEmpty(mistakes)) {
          return yield* because(mistakes);
        }

        return yield* Effect.void;
      }),
    };
  }),
);
