import type { Context, InferTypeOf } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import AccessEvent from "~/modules/access/models/access-event";
import AccessGroup from "~/modules/access/models/access-group";
import AccessLoan from "~/modules/access/models/access-loan";
import AccessOperator from "~/modules/access/models/access-operator";
import AccessPolicy from "~/modules/access/models/access-policy";
import AccessProgram from "~/modules/access/models/access-program";
import AccessUse from "~/modules/access/models/access-use";

export type StoredEvent = InferTypeOf<typeof AccessEvent>;
export type StoredGroup = InferTypeOf<typeof AccessGroup>;
export type StoredLoan = InferTypeOf<typeof AccessLoan>;
export type StoredOperator = InferTypeOf<typeof AccessOperator>;
export type StoredPolicy = InferTypeOf<typeof AccessPolicy>;
export type StoredProgram = InferTypeOf<typeof AccessProgram>;

/** Who can do what, and who did what. It stores, and `~/access` decides. */
export default class AccessModuleService extends MedusaService({
  AccessEvent,
  AccessGroup,
  AccessLoan,
  AccessOperator,
  AccessPolicy,
  AccessProgram,
  AccessUse,
}) {
  /** The version that is true now. Absent until the first save. */
  async latestPolicy(): Promise<StoredPolicy | undefined> {
    const [latest] = await this.listAccessPolicies({}, { order: { version: "DESC" }, take: 1 });
    return latest;
  }

  @InjectTransactionManager()
  async noteUse(
    use: { readonly who_id: string; readonly ability: string; readonly used_at: Date },
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const [known] = await this.listAccessUses(
      { who_id: use.who_id, ability: use.ability },
      { select: ["id"], take: 1 },
      context,
    );
    await (known
      ? this.updateAccessUses({ id: known.id, used_at: use.used_at }, context)
      : this.createAccessUses(use, context));
  }
}
