import { Array, Effect, Option, Record, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { Refused } from "~/connection";
import { CorreosExpress } from "~/known/correos-express";
import { fit } from "~/labels";
import type { Sheet } from "~/labels";
import { Declined, telephone, weight } from "~/parcel";
import type { Parcel, Part, Sent } from "~/parcel";
import * as Ask from "./ask";
import * as Pdf from "./pdf";

const HOST = "https://www.cexpr.es/wspsc";

/** The same document writes a code as a number in one answer, and as a text in the next one. */
const Code = Schema.Union([Schema.Number, Schema.NumberFromString]);

/** “DC_SP_apiRestSeguimientoEnviosk8s” v01.03: it always answers with a code. */
const Followed = Schema.Struct({ error: Code, mensajeError: Ask.maybe(Schema.String) });

/** “DC_SP_WS_GrabacionEnviosRest” v03.12. A box has 23 digits, and a number in JSON loses the last ones. */
const Recorded = Schema.Struct({
  codigoRetorno: Code,
  mensajeRetorno: Ask.maybe(Schema.String),
  datosResultado: Ask.maybe(Schema.String),
  listaBultos: Ask.maybe(Schema.Array(Schema.Struct({ codUnico: Schema.String }))),
});

/** “DC_SP_WS_apiRestEtiquetaTransporte” v01.01. */
const Labelled = Schema.Struct({
  listaEtiquetas: Ask.maybe(Schema.Array(Schema.String)),
  desErr: Ask.maybe(Schema.String),
  codErr: Code,
});

/** The codes for a customer code that is not right. 409 says only that the Parcel does not exist. */
const NOT_A_CUSTOMER = 408;

/** “REMITENTE: CODIGO NO EXISTE COMO CLIENTE”, or it is not one any more. */
const NOT_A_SENDER = 108;

/** What each code of “Listado de códigos de retorno” is about, where it is about a part that we send. */
const ABOUT: Record.ReadonlyRecord<string, Part> = {
  8: "from.name",
  10: "from.address",
  11: "from.city",
  12: "from.postalCode",
  16: "from.phone",
  19: "to.name",
  21: "to.address",
  22: "to.city",
  23: "to.postalCode",
  26: "to.name",
  27: "to.phone",
  33: "boxes",
  34: "boxes",
  39: "service",
  50: "boxes",
  100: "service",
  102: "service",
  113: "from.postalCode",
  115: "from.postalCode",
  124: "to.postalCode",
  126: "to.postalCode",
  134: "boxes",
  135: "boxes",
  140: "service",
};

const TYPES = { label: "1", "a4-of-3": "3", "a4-of-2": "4" } as const;

/** Its columns for a name and a city. A longer one is an error, and nobody can change their name. */
const COLUMN = 40;

const kilos = (grams: number): string => (grams / 1000).toFixed(3);

const body = (
  parcel: Parcel,
  { customer, sender }: { readonly customer: string; readonly sender: string },
) => ({
  solicitante: customer,
  ref: parcel.reference,
  codRte: sender,
  nomRte: parcel.from.name.slice(0, COLUMN),
  dirRte: parcel.from.address,
  pobRte: parcel.from.city.slice(0, COLUMN),
  codPosNacRte: parcel.from.postalCode,
  telefRte: telephone(parcel.from),
  nomDest: parcel.to.name.slice(0, COLUMN),
  dirDest: parcel.to.address,
  pobDest: parcel.to.city.slice(0, COLUMN),
  codPosNacDest: parcel.to.postalCode,
  contacDest: parcel.to.name.slice(0, COLUMN),
  telefDest: telephone(parcel.to),
  numBultos: String(parcel.boxes.length),
  kilos: kilos(weight(parcel)),
  producto: parcel.service,
  // The shop pays. “D” is for a Parcel that the Shopper pays at the door.
  portes: "P",
  listaBultos: parcel.boxes.map((grams, index) => ({
    orden: String(index + 1),
    kilos: kilos(grams),
  })),
});

export const layer = CorreosExpress.toLayer(
  Effect.map(Ask.make, (ask) => ({ user, password, customer, sender }) => {
    const post = (path: string, json: Schema.Json) =>
      HttpClientRequest.post(`${HOST}/${path}`).pipe(
        HttpClientRequest.basicAuth(user, password),
        HttpClientRequest.bodyJsonUnsafe(json),
        ask,
        Effect.filterOrFail(
          ({ status }) => status !== 401 && status !== 403,
          () =>
            new Refused({
              said: "It does not know this user with this password.",
              about: ["user", "password"],
            }),
        ),
      );

    return {
      check: post("apiRestSeguimientoEnviosk8s/json/seguimientoEnvio", {
        codigoCliente: customer,
        dato: "0000000000000000",
        idioma: "ES",
      }).pipe(
        Effect.flatMap(Ask.json(Followed)),
        Effect.filterOrFail(
          ({ error }) => error !== NOT_A_CUSTOMER,
          ({ mensajeError }) =>
            new Refused({
              said: mensajeError ?? "It does not know this customer.",
              about: ["customer"],
            }),
        ),
        Effect.asVoid,
      ),

      send: Effect.fn("CorreosExpress.send")(function* (parcel: Parcel) {
        const { codigoRetorno, mensajeRetorno, datosResultado, listaBultos } =
          yield* Effect.flatMap(
            post(
              "apiRestGrabacionEnviok8s/json/grabacionEnvio",
              body(parcel, { customer, sender }),
            ),
            Ask.json(Recorded),
          );
        const said = mensajeRetorno?.trim() || `It answers with the code ${codigoRetorno}.`;
        if (codigoRetorno === NOT_A_SENDER) {
          return yield* new Refused({ said, about: ["sender"] });
        }
        if (codigoRetorno !== 0) {
          return yield* new Declined({
            said,
            about: Option.toArray(Record.get(ABOUT, String(codigoRetorno))),
          });
        }
        const boxes = (listaBultos ?? []).map(({ codUnico }) => codUnico);
        if (!datosResultado || !Array.isReadonlyArrayNonEmpty(boxes)) {
          return yield* Ask.strange();
        }

        return { number: datosResultado, whole: datosResultado, boxes };
      }),

      print: Effect.fn("CorreosExpress.print")(function* ({ whole }: Sent, sheet: Sheet) {
        const { paper, place } = fit(CorreosExpress.labels, sheet);
        const { listaEtiquetas, desErr, codErr } = yield* Effect.flatMap(
          post("apiRestEtiquetaTransporte/json/etiquetaTransporte", {
            keyCli: sender,
            nenvio: whole,
            tipo: TYPES[paper],
            posicionEtiqueta: String(place),
          }),
          Ask.json(Labelled),
        );
        if (codErr !== 0) {
          return yield* new Declined({
            said: desErr?.trim() || `It answers with the code ${codErr}.`,
            about: [],
          });
        }

        return yield* Pdf.join(listaEtiquetas ?? []);
      }),
    };
  }),
);
