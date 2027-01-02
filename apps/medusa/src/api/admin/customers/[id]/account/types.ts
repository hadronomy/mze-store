type Time = string;

/** How a person enters beside the Sign-in Code, which always works. */
export interface WayIn {
  readonly id: string;
  readonly kind: "provider" | "passkey";
  /** The ID of a provider, or where a passkey lives. */
  readonly name: string | null;
  readonly since: Time | null;
}

export interface Device {
  readonly id: string;
  readonly browser: string | null;
  readonly system: string | null;
  readonly is_phone: boolean;
  /** Exact to a day: the Account service writes it once a day. */
  readonly used_at: Time;
}

export interface Move {
  readonly email: string;
  readonly due_at: Time;
  readonly state: "asked" | "confirmed" | "stopped";
}

export interface KnownAccount {
  readonly email: string;
  readonly since: Time;
  readonly ways: ReadonlyArray<WayIn>;
  readonly devices: ReadonlyArray<Device>;
  readonly move: Move | null;
}

export type AccountResponse =
  | { readonly state: "known"; readonly account: KnownAccount }
  /** A guest. */
  | { readonly state: "none" }
  /** The Account service does not answer. */
  | { readonly state: "silent" };
