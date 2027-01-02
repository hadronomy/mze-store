import { Array, Effect, Layer, Option, Record, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";
import { Domestic } from "~/known/correos";
import { Box, Number as Shipment } from "~/known/correos-express";
import { PostalCode } from "~/postal-code";
import * as Pdf from "./pdf";
import type { SheetName } from "./pdf";

/** What a company sees of a request: the texts that can be a part of the account. */
interface Asked {
  readonly path: string;
  readonly text: string;
  /** The body, when it is JSON. */
  readonly json: string;
}

type Answer = (asked: Asked) => Response | Promise<Response>;

const json = (body: Schema.Json, status = 200): Response => Response.json(body, { status });

const soap = (name: string, namespace: string, result: string): Response =>
  new Response(
    `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${name}Response xmlns="${namespace}"><${name}Result>${result}</${name}Result></${name}Response></s:Body></s:Envelope>`,
    { headers: { "content-type": "text/xml; charset=utf-8" } },
  );

const isWrong = ({ text }: Asked): boolean => text.includes("wrong");

/** No two Parcels of a pretend company have the same number, also after it starts again. */
const serial = (() => {
  let last = Date.now();

  return (length: number): string => {
    last += 1;

    return String(last).slice(-length).padStart(length, "0");
  };
})();

/** A street that no company finds, to see what a “no” to a Parcel looks like. */
const isNowhere = (address: string): boolean => address.toLowerCase().includes("nowhere");

const orders = (boxes: number): ReadonlyArray<string> =>
  Array.makeBy(boxes, (index) => String(index + 1).padStart(2, "0"));

const Recording = Schema.Struct({
  dirDest: Schema.String,
  codPosNacDest: PostalCode,
  numBultos: Schema.NumberFromString,
});

const Labelling = Schema.Struct({
  nenvio: Schema.String,
  tipo: Schema.Literals(["1", "3", "4"]),
  posicionEtiqueta: Schema.NumberFromString,
});

const SHEET_OF = { 1: "label", 3: "third", 4: "half" } as const satisfies Record<string, SheetName>;

/** The boxes of each number, until the process ends. The real company keeps them too. */
const recorded = new Map<string, ReadonlyArray<string>>();

const correosExpress = {
  record: (body: string): Response => {
    const {
      dirDest,
      codPosNacDest: to,
      numBultos,
    } = Schema.decodeSync(Schema.fromJsonString(Recording))(body);
    if (isNowhere(dirDest)) {
      return json({
        codigoRetorno: 124,
        mensajeRetorno: "DESTINATARIO: CP NO ENCONTRADO",
        datosResultado: null,
        listaBultos: null,
      });
    }
    const said = { serial: `69${serial(13)}` };
    const boxes = orders(numBultos).map((box) => ({
      orden: box,
      codUnico: Box.write({ ...said, box, to }),
    }));
    recorded.set(
      Shipment.write(said),
      boxes.map(({ codUnico }) => codUnico),
    );

    return json({
      codigoRetorno: 0,
      mensajeRetorno: "",
      datosResultado: Shipment.write(said),
      listaBultos: boxes,
    });
  },
  label: async (body: string): Promise<Response> => {
    const { nenvio, tipo, posicionEtiqueta } = Schema.decodeSync(Schema.fromJsonString(Labelling))(
      body,
    );

    return json({
      listaEtiquetas: [
        await Pdf.labels(
          "Correos Express",
          recorded.get(nenvio) ?? [nenvio],
          SHEET_OF[tipo],
          posicionEtiqueta,
        ),
      ],
      desErr: null,
      codErr: 0,
    });
  },
};

const Registering = Schema.Struct({
  shipments: Schema.NonEmptyArray(
    Schema.Struct({
      packages: Schema.Array(Schema.Struct({ packageId: Schema.String })),
      addressee: Schema.Struct({ address: Schema.String, cp: PostalCode }),
    }),
  ),
});

const Printing = Schema.Struct({
  print: Schema.Struct({
    shipments: Schema.Array(Schema.String),
    labelPrintMode: Schema.Literals([1, 2]),
    labelPrintInitialPosition: Schema.Number,
  }),
});

const correos = {
  register: (body: string): Response => {
    const {
      shipments: [{ packages, addressee }],
    } = Schema.decodeSync(Schema.fromJsonString(Registering))(body);
    if (isNowhere(addressee.address)) {
      return json({
        result: "0",
        shipments: [
          {
            validationErrorCount: 1,
            error: [
              {
                errorCode: 1003,
                description: "Código postal del destinatario inválido o no existe",
                errorFieldName: "cp",
              },
            ],
          },
        ],
      });
    }
    const number = `XXXX98${serial(7)}`;

    return json(
      {
        result: "1",
        shipments: [
          {
            validationErrorCount: 0,
            shipmentCode: `PQ${number}T`,
            packages: orders(packages.length).map((box) => ({
              packageId: box,
              packageCode: Domestic.write({
                product: "PQ",
                serial: number,
                box,
                to: addressee.cp,
              }),
            })),
          },
        ],
      },
      201,
    );
  },
  label: async (body: string): Promise<Response> => {
    const { print } = Schema.decodeSync(Schema.fromJsonString(Printing))(body);

    return json(
      {
        pdf: await Pdf.labels(
          "Correos",
          print.shipments,
          print.labelPrintMode === 2 ? "label" : "half",
          print.labelPrintInitialPosition - 1,
        ),
        error: "",
      },
      201,
    );
  },
};

/** Each company by its address, with its own way to say no. They are the answers of the real ones. */
const companies: Record.ReadonlyRecord<string, Answer> = {
  "www.cexpr.es": (asked) => {
    if (isWrong(asked)) {
      return new Response("<html><head><title>401 Authorization Required</title></head></html>", {
        status: 401,
        headers: { "content-type": "text/html" },
      });
    }
    if (asked.path.endsWith("/grabacionEnvio")) {
      return correosExpress.record(asked.json);
    }
    if (asked.path.endsWith("/etiquetaTransporte")) {
      return correosExpress.label(asked.json);
    }

    return json({
      error: 409,
      mensajeError: "No existe el número de envío para el código cliente",
    });
  },
  "apioauthcid.correos.es": (asked) => {
    if (asked.text.includes("sleeping")) {
      return json({ message: "Not subscribed to the app" }, 203);
    }

    return isWrong(asked)
      ? json({ message: "Unauthorized" }, 401)
      : json({ idToken: "pretend-token", tokenType: "Bearer", expiresIn: 30 });
  },
  "api1.correos.es": (asked) => {
    if (isWrong(asked)) {
      return json({ error: "Invalid Client" }, 401);
    }
    if (asked.path.endsWith("/delivery")) {
      return correos.register(asked.json);
    }
    if (asked.path.endsWith("/labels/print")) {
      return correos.label(asked.json);
    }
    if (asked.path.includes("/delivery/annulment")) {
      return json({ message: "Preregistro Anulado con éxito", errors: [] }, 201);
    }

    return json({ code: "404" }, 404);
  },
  "servicios.api.seur.io": (asked) => {
    if (/client_(?:id|secret)=wrong/u.test(asked.text)) {
      return json({ error: "invalid_client", error_description: "Invalid client" }, 401);
    }

    return isWrong(asked)
      ? json({ error: "invalid_grant", error_description: "Invalid user credentials" }, 401)
      : json({ access_token: "pretend-token", expires_in: 30 });
  },
  "api.cttexpress.com": (asked) =>
    isWrong(asked)
      ? json({ error: { error_code: "400", error_type: "BAD_REQUEST" } }, 400)
      : json({ access_token: "pretend-token", expires_in: 86_400 }),
  "wsclientes.asmred.com": (asked) =>
    soap(
      "GetMaestroValijas",
      "http://www.asmred.com/",
      isWrong(asked)
        ? "<Codigo>-2</Codigo><Descripcion>El cliente no existe, está dado de baja o no tiene cliente asociado</Descripcion>"
        : "<Codigo>0</Codigo>",
    ),
  "trackingservice.mrw.es": (asked) =>
    soap(
      "GetEnvios",
      "http://tempuri.org/",
      `<MensajeSeguimiento>${
        isWrong(asked) ? "El usuario o password no son correctos." : "No se han encontrado envíos."
      }</MensajeSeguimiento>`,
    ),
};

const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): string =>
  body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "";

const textsOf = (request: HttpClientRequest.HttpClientRequest): string => {
  const { headers } = request;

  return [
    atob(headers["authorization"]?.match(/^Basic (.+)$/u)?.[1] ?? ""),
    headers["client_id"],
    headers["client_secret"],
    bodyOf(request),
  ].join("\n");
};

/**
 * The companies without the companies, for a test or a look at the admin panel without a contract.
 *
 * It accepts every account, with three exceptions. A company refuses a value with `wrong` in it. It is
 * away when a value has `away` in it. Correos did not activate yet an application with `sleeping` in it.
 * No company finds a street with `nowhere` in it.
 */
export const layer = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const asked = { path: url.pathname, text: textsOf(request), json: bodyOf(request) };
      const company = Record.get(companies, url.hostname);
      if (Option.isNone(company) || asked.text.includes("away")) {
        return yield* new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request, description: "Nobody is here." }),
        });
      }

      const answer = yield* Effect.promise(async () => company.value(asked));

      return HttpClientResponse.fromWeb(request, answer);
    }),
  ),
);
