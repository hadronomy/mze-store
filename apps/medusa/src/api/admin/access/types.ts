import type { AbilityId } from "~/access/shop";

/** What the admin panel needs to know about the person in front of it. */
export interface MyAccessResponse {
  readonly name: string;
  readonly groups: ReadonlyArray<string>;
  readonly is_owner: boolean;
  readonly abilities: ReadonlyArray<AbilityId>;
}
