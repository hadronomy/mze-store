import { Clock, Effect, Fiber, Layer, Ref } from "effect";
import * as TestClock from "effect/testing/TestClock";
import { describe, expect, it } from "@effect/vitest";

import { AuthenticationFailed, TransportFailed, UnexpectedStatus } from "~/error";
import type { ReadCatalogBatchError } from "~/error";
import * as OdooBridge from "~/odoo-bridge";

/** An Odoo that fails every time, and the seconds at which somebody asked. */
const failingWith = Effect.fnUntraced(function* (error: ReadCatalogBatchError) {
  const asked = yield* Ref.make<ReadonlyArray<number>>([]);
  const layer = Layer.succeed(OdooBridge.Service, {
    checkContract: () => Effect.die("not used"),
    readImage: () => Effect.die("not used"),
    readInvoices: () => Effect.die("not used"),
    readStock: () => Effect.die("not used"),
    send: () => Effect.die("not used"),
    readCatalogBatch: () =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        yield* Ref.update(asked, (all) => [...all, now / 1000]);
        return yield* Effect.fail(error);
      }),
  });
  const fiber = yield* OdooBridge.readCatalogBatch().pipe(
    Effect.provide(OdooBridge.patient.pipe(Layer.provide(layer))),
    Effect.flip,
    Effect.forkChild,
  );
  yield* TestClock.adjust("10 minutes");
  return { asked: yield* Ref.get(asked), failure: yield* Fiber.join(fiber) };
});

describe("OdooBridge.patient", () => {
  it.effect("asks again, waits longer each time, and then gives the failure", () =>
    Effect.gen(function* () {
      const { asked, failure } = yield* failingWith(new TransportFailed());

      expect(asked).toEqual([0, 2, 6, 14, 30, 60]);
      expect(failure._tag).toBe("TransportFailed");
    }),
  );

  it.effect("asks once when only a person can help", () =>
    Effect.gen(function* () {
      const { asked } = yield* failingWith(new AuthenticationFailed({ status: 401 }));

      expect(asked).toEqual([0]);
    }),
  );

  it.each([
    [404, false],
    [429, true],
    [503, true],
  ])("knows if HTTP %i can pass", (status, isRetryable) => {
    expect(new UnexpectedStatus({ status }).isRetryable).toBe(isRetryable);
  });
});
