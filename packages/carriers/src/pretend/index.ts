import { Effect, Layer, Option, Record } from "effect";
import type { Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

/** What a company sees of a request: the texts that can be a part of the account. */
interface Asked {
  readonly path: string;
  readonly text: string;
}

type Answer = (asked: Asked) => Response;

const json = (body: Schema.Json, status = 200): Response => Response.json(body, { status });

const soap = (name: string, namespace: string, result: string): Response =>
  new Response(
    `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${name}Response xmlns="${namespace}"><${name}Result>${result}</${name}Result></${name}Response></s:Body></s:Envelope>`,
    { headers: { "content-type": "text/xml; charset=utf-8" } },
  );

const isWrong = ({ text }: Asked): boolean => text.includes("wrong");

/** Each company by its address, with its own way to say no. They are the answers of the real ones. */
const companies: Record.ReadonlyRecord<string, Answer> = {
  "www.cexpr.es": (asked) =>
    isWrong(asked)
      ? new Response("<html><head><title>401 Authorization Required</title></head></html>", {
          status: 401,
          headers: { "content-type": "text/html" },
        })
      : json({
          error: 409,
          mensajeError: "No existe el número de envío para el código cliente",
        }),
  "apioauthcid.correos.es": (asked) => {
    if (asked.text.includes("sleeping")) {
      return json({ message: "Not subscribed to the app" }, 203);
    }

    return isWrong(asked)
      ? json({ message: "Unauthorized" }, 401)
      : json({ idToken: "pretend-token", tokenType: "Bearer", expiresIn: 30 });
  },
  "api1.correos.es": (asked) =>
    isWrong(asked) ? json({ error: "Invalid Client" }, 401) : json({ code: "404" }, 404),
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

const textsOf = ({ body, headers }: HttpClientRequest.HttpClientRequest): string =>
  [
    atob(headers["authorization"]?.match(/^Basic (.+)$/u)?.[1] ?? ""),
    headers["client_id"],
    headers["client_secret"],
    body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "",
  ].join("\n");

/**
 * The companies without the companies, for a test or a look at the admin panel without a contract.
 *
 * It accepts every account, with three exceptions. A company refuses a value with `wrong` in it. It is
 * away when a value has `away` in it. Correos did not activate yet an application with `sleeping` in it.
 */
export const layer = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request, url) =>
    Effect.gen(function* () {
      const asked = { path: url.pathname, text: textsOf(request) };
      const company = Record.get(companies, url.hostname);
      if (Option.isNone(company) || asked.text.includes("away")) {
        return yield* new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request, description: "Nobody is here." }),
        });
      }

      return HttpClientResponse.fromWeb(request, company.value(asked));
    }),
  ),
);
