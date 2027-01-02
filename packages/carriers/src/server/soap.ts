import { Effect, Record, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import type { NoAnswer } from "~/connection";
import { strange } from "./ask";
import type { Ask } from "./ask";

/** One operation of a SOAP 1.1 service. */
export interface Operation<S extends Schema.Constraint> {
  readonly url: string;
  readonly namespace: string;
  /** What its WSDL calls `soapAction`. */
  readonly action: string;
  readonly name: string;
  /** What is inside `<nameResponse>`. Every value is a text. */
  readonly answer: S;
}

/** The order counts: a .NET service does not see a field that comes too early. */
type Body = ReadonlyArray<readonly [name: string, value: string]>;

const writer = new XMLBuilder({ ignoreAttributes: false });
const reader = new XMLParser({ removeNSPrefix: true, parseTagValue: false });

const envelope = (name: string, namespace: string, body: Body): string =>
  writer.build({
    "soap:Envelope": {
      "@_xmlns:soap": "http://schemas.xmlsoap.org/soap/envelope/",
      "soap:Body": { [name]: { "@_xmlns": namespace, ...Object.fromEntries(body) } },
    },
  });

/** Calls it, and gives what is inside its answer. A `Fault` is an answer that nobody can read. */
export const call = <S extends Schema.Constraint & { readonly DecodingServices: never }>(
  ask: Ask,
  { url, namespace, action, name, answer }: Operation<S>,
  body: Body,
): Effect.Effect<S["Type"], NoAnswer> => {
  const Answer = Schema.Struct({
    Envelope: Schema.Struct({ Body: Schema.Record(Schema.String, answer) }),
  });
  const read = Schema.decodeUnknownSync(Answer);

  return ask(
    HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeader("SOAPAction", `"${action}"`),
      HttpClientRequest.bodyText(envelope(name, namespace, body), "text/xml; charset=utf-8"),
    ),
  ).pipe(
    Effect.flatMap(({ text }) =>
      text.pipe(
        Effect.flatMap((xml) => Effect.try(() => read(reader.parse(xml)))),
        Effect.flatMap(({ Envelope }) =>
          Effect.fromOption(Record.get(Envelope.Body, `${name}Response`)),
        ),
        Effect.mapError(strange),
      ),
    ),
  );
};
