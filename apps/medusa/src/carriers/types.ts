import type { Carriers } from "@mze-store/carriers";

/** What a Carrier says about an account. `about` has the names of the fields that it means. */
export type Answer =
  | { readonly _tag: "Accepted" }
  | { readonly _tag: "Refused"; readonly said: string; readonly about: ReadonlyArray<string> }
  | { readonly _tag: "NoAnswer"; readonly why: string };

/** An account as an Operator sees it. A secret never comes back. */
export interface KnownAccount {
  readonly id: string;
  /** The fields that are not secret. */
  readonly fields: Readonly<Record<string, string>>;
  readonly services: ReadonlyArray<string>;
  /** When somebody typed the secrets. */
  readonly typed_at: string;
  readonly accepted_at: string;
  readonly refused: { readonly since: string; readonly said: string } | null;
}

export interface CarrierAccountsResponse {
  readonly accounts: ReadonlyArray<KnownAccount>;
  /** How many of the last Parcels each one brought, with an account or without. */
  readonly used: Carriers.Used<string>;
}

/** One Carrier Service, by the names that the code and the contract use. */
export interface ChosenService {
  readonly carrier: string;
  readonly service: string;
}

export interface CarrierRulesResponse {
  /** Where the shop delivers, and who brings the Parcels there. */
  readonly zones: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** It stays when the service goes away, so that the page can say what is missing. */
    readonly choice: ChosenService | null;
  }>;
}

/** What came of a try to save. Only `Accepted` saved something. */
export interface SaveAccountResponse extends CarrierAccountsResponse {
  readonly answer: Answer;
}
