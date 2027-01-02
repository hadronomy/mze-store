import { z } from "zod";

/** What a provider says about a person, as far as the joining rule reads it. */
export const Claims = z.looseObject({
  email: z.string().toLowerCase(),
  email_verified: z.boolean().optional(),
  /** Google: the organisation that runs the mailbox. */
  hd: z.string().optional(),
});
export type Claims = z.infer<typeof Claims>;

export interface Provider<Id extends string = string, Secrets extends string = string> {
  readonly id: Id;
  /** On the button. */
  readonly title: string;
  /** The start of its two settings: `GOOGLE` reads `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. */
  readonly secrets: Secrets;
  readonly issuer: string;
  readonly scopes: ReadonlyArray<string>;
  /**
   * Whether the provider itself runs this mailbox, or the organisation that does.
   *
   * A verified email is less than that. The provider checked the mailbox once, maybe years ago, and
   * another person can have it today.
   */
  readonly vouches: (claims: Claims) => boolean;
}

/** A provider with the two settings that turn it on. */
export interface Ready extends Provider {
  readonly clientId: string;
  readonly clientSecret: string;
}

type Definition<Id extends string, Secrets extends string> = Pick<
  Provider<Id, Secrets>,
  "id" | "title" | "secrets" | "issuer"
> &
  Partial<Provider<Id, Secrets>>;

/** Any service that speaks OpenID Connect. Without `vouches`, a person proves their mailbox once. */
export const oidc = <const Id extends string, const Secrets extends string>(
  provider: Definition<Id, Secrets>,
): Provider<Id, Secrets> => ({
  scopes: ["openid", "email", "profile"],
  vouches: () => false,
  ...provider,
});

export * as Provider from "./provider";
