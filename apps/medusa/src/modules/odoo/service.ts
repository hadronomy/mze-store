import { isDeepStrictEqual } from "node:util";
import type { Context, InferTypeOf, MedusaContainer } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import OdooContact from "~/modules/odoo/models/odoo-contact";
import OdooStock from "~/modules/odoo/models/odoo-stock";
import OnlineAllocation from "~/modules/odoo/models/online-allocation";
import SyncRecord from "~/modules/odoo/models/sync-record";
import UntaxedProvince from "~/modules/odoo/models/untaxed-province";
import type { Check, OdooOptions, SwitchedOff } from "~/modules/odoo/types";
import type { OdooConnection } from "~/odoo/connection";
import { CHECK_EVERY_MS } from "~/odoo/schedule";

export type Contact = InferTypeOf<typeof OdooContact>;
export type Stock = Pick<
  InferTypeOf<typeof OdooStock>,
  | "keep_back"
  | "read_at"
  | "reason"
  | "changed_at"
  | "changed_count"
  | "uncounted_count"
  | "signalled_at"
>;

export type Sync = InferTypeOf<typeof SyncRecord>;

export type Untaxed = Pick<InferTypeOf<typeof UntaxedProvince>, "province" | "reason">;

type Allocation = InferTypeOf<typeof OnlineAllocation>;

/** Before the first Stock Reading, and with what an Operator did not decide yet. */
const UNREAD: Stock = {
  keep_back: 1,
  read_at: null,
  reason: null,
  changed_at: null,
  changed_count: 0,
  uncounted_count: 0,
  signalled_at: null,
};

/** After a longer time without a check, Medusa itself was away, and nobody knows what Odoo did. */
const GAP_MS = 3 * CHECK_EVERY_MS;

/**
 * What Medusa knows about its connection to Odoo. Two callers must not write at
 * the same time: `~/invoice/deliver`, `~/odoo/contact`, `~/orders/follow`,
 * `~/stock/reading`, and `~/stock/shelves` hold the locks.
 */
export default class OdooModuleService extends MedusaService({
  OdooContact,
  OdooStock,
  OnlineAllocation,
  SyncRecord,
  UntaxedProvince,
}) {
  readonly connection: OdooConnection;

  constructor(container: MedusaContainer, { connection }: OdooOptions) {
    super(container);
    this.connection = connection;
  }

  /** The stretch that lasts. There is none before the first check. */
  async currentContact(): Promise<Contact | null> {
    const [current] = await this.listOdooContacts(
      { ended_at: null },
      { take: 1, order: { since: "DESC" } },
    );

    return current ?? null;
  }

  /** The stretches that ended after `from`, and the one that lasts. The oldest is first. */
  async contactsSince(from: Date): Promise<Array<Contact>> {
    return this.listOdooContacts(
      { $or: [{ ended_at: null }, { ended_at: { $gte: from } }] },
      { order: { since: "ASC" } },
    );
  }

  /** An import that an Operator starts by hand says nothing while Automatic is off. */
  async noteCheck(check: Check, now = new Date()): Promise<void> {
    const current = await this.currentContact();
    const reason = check.state === "answered" ? null : check.reason;
    if (current?.state === "off") {
      return;
    }
    const isGap = current !== null && now.getTime() - current.seen_at.getTime() > GAP_MS;
    if (current?.state === check.state && !isGap) {
      await this.updateOdooContacts({ id: current.id, seen_at: now, reason });
      return;
    }

    await this.turnTo(
      { state: check.state, reason, since: now, seen_at: now },
      isGap ? current.seen_at : now,
    );
  }

  async switchOff({ operatorId, undid }: SwitchedOff, now = new Date()): Promise<void> {
    if ((await this.currentContact())?.state !== "off") {
      await this.turnTo(
        { state: "off", operator_id: operatorId, undid, since: now, seen_at: now },
        now,
      );
    }
  }

  /** The next check says how Odoo is. Until then nobody knows. */
  async switchOn(now = new Date()): Promise<void> {
    const current = await this.currentContact();
    if (current?.state === "off") {
      await this.updateOdooContacts({ id: current.id, ended_at: now });
    }
  }

  async stock(): Promise<Stock> {
    const [known] = await this.listOdooStocks({}, { take: 1 });

    return known ?? UNREAD;
  }

  async noteStock(news: Partial<Stock>): Promise<void> {
    const [known] = await this.listOdooStocks({}, { take: 1, select: ["id"] });
    await (known
      ? this.updateOdooStocks({ id: known.id, ...news })
      : this.createOdooStocks({ ...UNREAD, ...news }));
  }

  /** The Online Allocation of each of these Inventory Items that has one. */
  async allocationsOf(itemIds: ReadonlyArray<string>): Promise<ReadonlyMap<string, number>> {
    const known = await this.listOnlineAllocations({ inventory_item_id: [...itemIds] });

    return new Map(known.map((row) => [row.inventory_item_id, row.quantity]));
  }

  /** The Orders whose pieces Odoo can still count as free. */
  async uncountedOrders(): Promise<ReadonlyArray<string>> {
    const records = await this.listSyncRecords(
      { kind: "order", counted_at: null },
      { select: ["key"] },
    );

    return records.map(({ key }) => key);
  }

  /** A Stock Reading left the pieces of these Orders out. */
  async noteCounted(orderIds: ReadonlyArray<string>, now = new Date()): Promise<void> {
    await this.updateSyncRecords({
      selector: { kind: "order", key: [...orderIds] },
      data: { counted_at: now },
    });
  }

  /** The Invoices and credit notes that the Shopper does not have, and that can go out now. */
  async undelivered(now = new Date()): Promise<Array<Sync>> {
    return this.listSyncRecords(
      {
        state: "accepted",
        invoice_id: { $ne: null },
        delivered_at: null,
        next_try_at: { $lte: now },
      },
      { order: { happened_at: "ASC" } },
    );
  }

  /** The Variants that have pieces in Odoo for the web, and that the web does not sell. */
  async countStopped(keepBack: number): Promise<number> {
    const [, count] = await this.listAndCountOnlineAllocations(
      { quantity: 0, free: { $gt: keepBack } },
      { take: 1, select: ["id"] },
    );

    return count;
  }

  /** Replaces what the latest Catalog Import said about the Provinces. */
  @InjectTransactionManager()
  async noteUntaxed(
    untaxed: ReadonlyArray<Untaxed>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const before = await this.listUntaxedProvinces({}, {}, context);
    const textOf = ({ province, reason }: Untaxed) => `${province} ${reason}`;
    if (isDeepStrictEqual(before.map(textOf).toSorted(), untaxed.map(textOf).toSorted())) {
      return;
    }
    await this.deleteUntaxedProvinces(
      before.map(({ id }) => id),
      context,
    );
    await this.createUntaxedProvinces([...untaxed], context);
  }

  @InjectTransactionManager()
  async allocate(
    wanted: ReadonlyMap<string, Pick<Allocation, "free" | "quantity">>,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const rows = [...wanted].map(([inventory_item_id, numbers]) => ({
      inventory_item_id,
      ...numbers,
    }));
    const before = await this.listOnlineAllocations(
      { inventory_item_id: [...wanted.keys()] },
      { select: ["id"] },
      context,
    );
    await this.deleteOnlineAllocations(
      before.map(({ id }) => id),
      context,
    );
    await this.createOnlineAllocations(rows, context);
  }

  @InjectTransactionManager()
  protected async turnTo(
    next: Pick<Contact, "state" | "since" | "seen_at"> & Partial<Contact>,
    endedAt: Date,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const current = await this.listOdooContacts({ ended_at: null }, { select: ["id"] }, context);
    await this.updateOdooContacts(
      current.map(({ id }) => ({ id, ended_at: endedAt })),
      context,
    );
    await this.createOdooContacts(next, context);
  }
}
