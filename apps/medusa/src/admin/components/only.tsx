import type { ReactNode } from "react";
import { Shop } from "../../access/shop";
import type { AbilityId } from "../../access/shop";
import { useCan } from "../lib/me";

/**
 * Controls that need an Ability. Without it they stay in view and do nothing, so a
 * person learns what the shop can do and whom to ask. A `fieldset` does this for
 * every control inside, and it leaves the links alone.
 */
export function Only({ can, children }: { can: AbilityId; children: ReactNode }): ReactNode {
  const isAllowed = useCan(can);

  return (
    <fieldset
      disabled={!isAllowed}
      title={isAllowed ? undefined : `You do not have “${Shop.get(can).title}”.`}
      className="contents"
    >
      {children}
    </fieldset>
  );
}
