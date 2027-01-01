import type { AccessDetail } from "./detail";
import type { AbilityId } from "./shop";

type Time = string;

/** What the admin panel needs to know about the person in front of it. */
export interface MyAccessResponse {
  readonly name: string;
  readonly groups: ReadonlyArray<string>;
  readonly is_owner: boolean;
  readonly abilities: ReadonlyArray<AbilityId>;
  /** The Operator Group through whose eyes they look at the admin. */
  readonly look: string | null;
}

export interface GroupAccess {
  readonly name: string;
  readonly abilities: ReadonlyArray<AbilityId>;
  /** It always has everything, and nobody can change that. */
  readonly is_owners: boolean;
  /** Nobody in the group used these for a long time. */
  readonly unused: ReadonlyArray<AbilityId>;
  readonly people: ReadonlyArray<string>;
}

export interface PersonAccess {
  /** The User in Medusa. */
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly from: "pocket-id" | "password";
  /** False when Pocket ID closed this person, and did not remove them. */
  readonly is_active: boolean;
  readonly seen_at: Time | null;
}

export interface LoanAccess {
  readonly id: string;
  readonly user_id: string;
  readonly ability: AbilityId;
  readonly until: Time;
  readonly given_by: string;
}

export interface ProgramAccess {
  /** The key in Medusa. */
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly abilities: ReadonlyArray<AbilityId>;
  readonly until: Time | null;
  readonly used_at: Time | null;
  readonly given_by: string | null;
  readonly created_at: Time;
}

/** Everything on the Access page, except the Activity. */
export interface AccessResponse {
  readonly version: number;
  readonly groups: ReadonlyArray<GroupAccess>;
  readonly people: ReadonlyArray<PersonAccess>;
  readonly loans: ReadonlyArray<LoanAccess>;
  readonly programs: ReadonlyArray<ProgramAccess>;
}

/** The answer for a new key. The token is here one time, and never again. */
export interface NewProgramResponse {
  readonly id: string;
  readonly token: string;
  readonly access: AccessResponse;
}

export interface Event {
  readonly id: string;
  readonly at: Time;
  readonly who: {
    readonly name: string;
    readonly kind: "operator" | "program" | "pocket-id";
  };
  readonly ability: AbilityId | null;
  readonly method: string;
  readonly path: string;
  readonly detail: AccessDetail | null;
  /** What it was about, with the address of its page in the admin. */
  readonly subject: { readonly label: string; readonly to: string } | null;
  /** The newest change of the Access Policy, which can go back. */
  readonly can_undo: boolean;
}

export interface ActivityResponse {
  readonly events: ReadonlyArray<Event>;
  readonly count: number;
}
