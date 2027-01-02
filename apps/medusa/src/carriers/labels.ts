import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { Parcel } from "@mze-store/carriers";
import type { Labels, No as CarrierNo } from "@mze-store/carriers";
import { Effect, Option } from "effect";
import type { Result } from "effect";
import { CARRIERS_MODULE } from "~/modules/carriers";
import type { CarriersModuleService } from "~/modules/carriers";
import { Known, titleOf } from "~/parcels/known";
import type { CarrierId } from "~/parcels/known";
import { companies } from "./ask";
import type { Maker, No } from "~/parcels/types";
import { open } from "./vault";

/** What a Carrier needs to know of a Parcel, before anybody checked it. */
export type GivenParcel = typeof Parcel.Parcel.Encoded;

const accountsOf = (container: MedusaContainer) =>
  container.resolve<CarriersModuleService>(CARRIERS_MODULE);

/** The Carriers that can make a label for the shop now. */
export async function readMakers(container: MedusaContainer): Promise<ReadonlyArray<Maker>> {
  const accounts = await accountsOf(container).listCarrierAccounts({});
  const services = new Map(accounts.map((account) => [account.id, account.services]));

  return Known.list.flatMap(({ id, labels }) => {
    const has = labels && services.get(id);

    return has ? [{ carrier: id, services: has }] : [];
  });
}

/** Signs in to a Carrier that can make labels, with the account of the shop. */
const signIn = Effect.fn("Labels.signIn")(function* (container: MedusaContainer, id: CarrierId) {
  const carrier = Option.getOrUndefined(Known.find(id));
  const [account] = yield* Effect.promise(() =>
    accountsOf(container).listCarrierAccounts({ id }, { take: 1 }),
  );
  if (!carrier?.labels || !account) {
    return yield* Effect.die(
      new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `The shop cannot make a label of ${titleOf(id)}. Connect it in Settings › Carriers.`,
      ),
    );
  }

  return yield* carrier.connect(yield* Effect.promise(() => open(account.sealed)));
});

const plain = (error: CarrierNo): No =>
  error._tag === "NoAnswer"
    ? { _tag: "NoAnswer", why: error.why }
    : error._tag === "Declined"
      ? { _tag: "Declined", said: error.said, about: error.about }
      : { _tag: "Refused", said: error.said, about: error.about };

/** Runs something with a Carrier. Its “no” is an answer for the Operator, and not an error. */
const run = <Done>(
  task: Effect.Effect<Done, CarrierNo, Effect.Services<ReturnType<typeof signIn>>>,
): Promise<Result.Result<Done, No>> =>
  task.pipe(Effect.mapError(plain), Effect.result, Effect.provide(companies), Effect.runPromise);

/** Asks a Carrier for the number and the label of a Parcel. */
export const makeLabel = (container: MedusaContainer, id: CarrierId, given: GivenParcel) =>
  run(
    Effect.gen(function* () {
      const connection = yield* signIn(container, id);

      return yield* connection.send(yield* Parcel.read(given));
    }),
  );

/** The labels of all the boxes of a Parcel, as one PDF. */
export const printLabel = (
  container: MedusaContainer,
  id: CarrierId,
  sent: Parcel.Sent,
  sheet: Labels.Sheet,
) => run(Effect.flatMap(signIn(container, id), (connection) => connection.print(sent, sheet)));

/** Makes the Carrier forget a label. One that never can forgets nothing, and that is no failure. */
export const cancelLabel = (container: MedusaContainer, id: CarrierId, sent: Parcel.Sent) =>
  run(
    Effect.flatMap(signIn(container, id), (connection) =>
      connection.cancel ? connection.cancel(sent) : Effect.void,
    ),
  );
