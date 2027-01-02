import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";
import type { Canceller, Does, Printer } from "~/connection";
import { Correos, CorreosExpress } from "~/known/index";
import type { Seur } from "~/known/index";
import * as Labels from "~/labels";
import { read } from "~/parcel";

import * as Pretend from "~/pretend/index";
import * as Server from "~/server/index";

const express = { user: "w001", password: "p", customer: "12345", sender: "123456789" };
const correos = {
  identityId: "id",
  identitySecret: "s",
  developerId: "id",
  developerSecret: "s",
  contract: "1",
  customer: "2",
  labeller: "XXXX",
};

const shop = {
  name: "MIZONA ECOLÓGICA",
  address: "Calle Inventada, 1",
  city: "Puerto del Rosario",
  postalCode: "35600",
  phone: "+34 928 00 00 00",
};
const marta = {
  name: "Marta Díaz",
  address: "Calle del Sol, 3, 2º B",
  city: "Arrecife",
  postalCode: "35500",
  phone: "600 00 00 00",
};
const given = { service: "69", reference: "209914", from: shop, to: marta, boxes: [1400] as const };

const pretend = Server.layer.pipe(Layer.provide(Pretend.layer));

/** A company that gives the same answer to everything, and a list of what it got. */
const saying = (...answers: ReadonlyArray<() => Response>) => {
  const seen: Array<HttpClientRequest.HttpClientRequest> = [];
  const client = HttpClient.make((request) => {
    const answer = answers[Math.min(seen.length, answers.length - 1)];
    seen.push(request);

    return Effect.succeed(HttpClientResponse.fromWeb(request, answer?.() ?? new Response("")));
  });

  return {
    bodies: () =>
      seen.map(({ body }) =>
        body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "",
      ),
    layer: Layer.provide(Server.layer, Layer.succeed(HttpClient.HttpClient, client)),
  };
};

const pages = (file: Uint8Array) =>
  Effect.promise(async () =>
    (await PDFDocument.load(file)).getPages().map((page) => page.getSize()),
  );

const pdf = async (size: readonly [number, number]): Promise<string> => {
  const file = await PDFDocument.create();
  file.addPage([...size]);

  return file.saveAsBase64();
};

describe("a Parcel", () => {
  it.effect.each([
    [{ to: { ...marta, phone: "" } }, ["to.phone"], "It is not a Spanish number of nine digits."],
    [{ to: { ...marta, name: "  " } }, ["to.name"], "It is empty."],
    [{ from: { ...shop, postalCode: "356" } }, ["from.postalCode"], undefined],
    [{ boxes: [0] as const }, ["boxes"], "It weighs up to 100 kg."],
  ] as const)("names the part that no company can take", ([change, about, said]) =>
    Effect.gen(function* () {
      const declined = yield* Effect.flip(read({ ...given, ...change }));

      expect(declined).toMatchObject({ _tag: "Declined", about, ...(said && { said }) });
    }),
  );
});

describe("a label", () => {
  it.effect("of Correos Express has the number that the shop can read on the box", () =>
    Effect.gen(function* () {
      const { send, print } = yield* CorreosExpress.connect(express);
      const sent = yield* send(yield* read({ ...given, boxes: [1400, 600] }));
      const file = yield* print(sent, { paper: "label", place: 0 });

      expect(CorreosExpress.read(sent.number)).toMatchObject({ _tag: "Success" });
      expect(CorreosExpress.read(sent.boxes[0])).toMatchObject({
        success: { number: sent.number, box: "01", to: "35500" },
      });
      expect(yield* pages(file)).toHaveLength(2);
    }).pipe(Effect.provide(pretend)),
  );

  it.effect("starts at the place that is free on the sheet", () =>
    Effect.gen(function* () {
      const { send, print } = yield* CorreosExpress.connect(express);
      const sent = yield* send(yield* read({ ...given, boxes: [1400, 600] }));
      const first = yield* print(sent, { paper: "a4-of-3", place: 1 });
      const last = yield* print(sent, { paper: "a4-of-3", place: 2 });

      expect(yield* pages(first)).toHaveLength(1);
      expect(yield* pages(last)).toHaveLength(2);
    }).pipe(Effect.provide(pretend)),
  );

  it.effect("of Correos can be cancelled", () =>
    Effect.gen(function* () {
      const { send, print, cancel } = yield* Correos.connect(correos);
      const sent = yield* send(yield* read({ ...given, service: "PAFXB" }));

      expect(Correos.read(sent.number)).toMatchObject({ _tag: "Success" });
      expect(yield* pages(yield* print(sent, { paper: "a4", place: 0 }))).toHaveLength(1);
      yield* cancel(sent);
    }).pipe(Effect.provide(pretend)),
  );

  it.effect.each([
    [CorreosExpress, express, "69"],
    [Correos, correos, "PAFXB"],
  ] as const)("says which part $0.title does not find", ([carrier, account, service]) =>
    Effect.gen(function* () {
      const { send } = yield* carrier.connect(account);
      const declined = yield* Effect.flip(
        send(yield* read({ ...given, service, to: { ...marta, address: "Nowhere Street" } })),
      );

      expect(declined).toMatchObject({ _tag: "Declined", about: ["to.postalCode"] });
    }).pipe(Effect.provide(pretend)),
  );
});

describe("what Correos Express gets", () => {
  const recorded = () =>
    Response.json({
      codigoRetorno: 0,
      mensajeRetorno: "",
      datosResultado: "6330002001238987",
      listaBultos: [{ orden: "01", codUnico: "63300020012389801280107" }],
    });

  it.effect("is the whole Parcel, in kilos, with short names and a plain telephone", () =>
    Effect.gen(function* () {
      const { bodies, layer } = saying(recorded);
      const name = "María de los Ángeles Fernández de la Vega y Montemayor";
      const sent = yield* Effect.gen(function* () {
        const { send } = yield* CorreosExpress.connect(express);

        return yield* send(yield* read({ ...given, to: { ...marta, name }, boxes: [1400, 2] }));
      }).pipe(Effect.provide(layer));

      expect(sent).toEqual({
        number: "6330002001238987",
        whole: "6330002001238987",
        boxes: ["63300020012389801280107"],
      });
      expect(JSON.parse(bodies()[0] ?? "")).toMatchObject({
        solicitante: "12345",
        codRte: "123456789",
        ref: "209914",
        nomDest: name.slice(0, 40),
        telefDest: "600000000",
        telefRte: "928000000",
        numBultos: "2",
        kilos: "1.402",
        listaBultos: [
          { orden: "1", kilos: "1.400" },
          { orden: "2", kilos: "0.002" },
        ],
      });
    }),
  );

  it.effect.each([
    [108, "Refused", ["sender"]],
    [140, "Declined", ["service"]],
    [135, "Declined", ["boxes"]],
    [999, "Declined", []],
  ] as const)("says with the code %s what is not right", ([codigoRetorno, _tag, about]) =>
    Effect.gen(function* () {
      const { layer } = saying(() => Response.json({ codigoRetorno, mensajeRetorno: "NO" }));
      const no = yield* Effect.gen(function* () {
        const { send } = yield* CorreosExpress.connect(express);

        return yield* Effect.flip(send(yield* read(given)));
      }).pipe(Effect.provide(layer));

      expect(no).toMatchObject({ _tag, said: "NO", about });
    }),
  );

  it.effect("becomes one file, also when it sends a file for each box", () =>
    Effect.gen(function* () {
      const files = yield* Effect.promise(() => Promise.all([pdf([283, 425]), pdf([284, 425])]));
      const { layer } = saying(() =>
        Response.json({ listaEtiquetas: files, desErr: null, codErr: 0 }),
      );
      const file = yield* Effect.gen(function* () {
        const { print } = yield* CorreosExpress.connect(express);

        return yield* print(
          { number: "1", whole: "1", boxes: ["1", "2"] },
          { paper: "label", place: 0 },
        );
      }).pipe(Effect.provide(layer));

      expect((yield* pages(file)).map(({ width }) => width)).toEqual([283, 284]);
    }),
  );

  it.effect("never prints the page of an error", () =>
    Effect.gen(function* () {
      const { layer } = saying(() =>
        Response.json({ listaEtiquetas: [btoa("<html>")], desErr: null, codErr: 0 }),
      );
      const no = yield* Effect.gen(function* () {
        const { print } = yield* CorreosExpress.connect(express);

        return yield* Effect.flip(
          print({ number: "1", whole: "1", boxes: ["1"] }, { paper: "label", place: 0 }),
        );
      }).pipe(Effect.provide(layer));

      expect(no._tag).toBe("NoAnswer");
    }),
  );
});

describe("what Correos says", () => {
  const token = () => Response.json({ idToken: "t" });
  const registered = (errorCode: number) => () =>
    Response.json({
      result: "0",
      shipments: [
        { validationErrorCount: 1, packages: [{ error: [{ errorCode, description: "No" }] }] },
      ],
    });

  it.effect.each([
    [5002, "Refused", ["contract", "customer", "labeller"]],
    [1053, "Declined", ["to.phone"]],
    [4008, "Declined", ["boxes"]],
    [9999, "Declined", []],
  ] as const)("with the code %s", ([code, _tag, about]) =>
    Effect.gen(function* () {
      const no = yield* Effect.gen(function* () {
        const { send } = yield* Correos.connect(correos);

        return yield* Effect.flip(send(yield* read({ ...given, service: "PAFXB" })));
      }).pipe(Effect.provide(saying(token, registered(code)).layer));

      expect(no).toMatchObject({ _tag, said: "No", about });
    }),
  );

  it.effect("about a label that is gone already is a yes", () =>
    Effect.gen(function* () {
      const annulled = () =>
        Response.json({ message: "No", errors: [{ errorCode: 7003, description: "Ya" }] });
      const { bodies, layer } = saying(token, annulled);
      yield* Effect.gen(function* () {
        const { cancel } = yield* Correos.connect(correos);
        yield* cancel({ number: "A1", whole: "A", boxes: ["A1", "A2"] });
      }).pipe(Effect.provide(layer));

      expect(JSON.parse(bodies()[1] ?? "")).toMatchObject({ shipment: "A" });
    }),
  );
});

describe("what a company can do", () => {
  it("is in the type of its code", () => {
    expectTypeOf<Does<typeof Correos.labels>>().toExtend<Canceller>();
    expectTypeOf<Does<typeof CorreosExpress.labels>>().toExtend<Printer>();
    expectTypeOf<Does<typeof CorreosExpress.labels>>().not.toExtend<Canceller>();
    expectTypeOf<Does<typeof Seur.labels>>().not.toExtend<Printer>();
  });

  it("finds the paper of the company for the paper in the printer", () => {
    const { labels } = CorreosExpress;

    expect(Labels.fit(labels, { paper: "a4-of-2", place: 1 })).toEqual({
      paper: "a4-of-2",
      place: 1,
    });
    // The second half of one sheet is no place on another one.
    expect(Labels.fit(labels, { paper: "a4", place: 1 })).toEqual({ paper: "a4-of-3", place: 0 });
    expect(Labels.fit(Correos.labels, { paper: "a4-of-3", place: 2 })).toEqual({
      paper: "a4",
      place: 0,
    });
  });
});
