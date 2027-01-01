/** One way in for an Operator. */
export interface SignIn {
  readonly id: string;
  readonly identifier: string;
  readonly display_name: string;
  /** Medusa draws “credentials” and “redirect” itself. A “widget” has its own button on the login page. */
  readonly flow: "credentials" | "redirect" | "widget";
}

export interface SignInsResponse {
  readonly providers: ReadonlyArray<SignIn>;
}
