import type { BetterAuthOptions } from "better-auth";
import { getSessionFromCtx } from "better-auth/api";

import { Claims } from "./provider";
import type { Ready } from "./provider";

/** The page that started the sign-in gets this in `error`, and asks for one Sign-in Code. */
export const CODE_NEEDED = "sign_in_code_needed";

type Decide = NonNullable<NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]>;

/**
 * Decides if a person from a provider can open the Account of an email address, or make it.
 *
 * Yes when the provider runs that mailbox, and yes for a person who is already in that Account. All
 * others prove the mailbox with one Sign-in Code first. So no provider can give a mailbox away that
 * is not its own, and each Account has a proven email.
 */
export const joinIfSure =
  (providers: ReadonlyArray<Ready>): Decide =>
  async ({ user, source }, context) => {
    if (source.method !== "oauth" || source.action === "sign-in") {
      return undefined;
    }
    const provider = providers.find(({ id }) => id === source.oauth?.providerId);
    const claims = Claims.safeParse(source.oauth?.profile);
    if (claims.success && provider?.vouches(claims.data)) {
      return undefined;
    }
    const session = await getSessionFromCtx(context);

    return source.action === "link-account" && session?.user.id === user.id
      ? undefined
      : { error: CODE_NEEDED };
  };
