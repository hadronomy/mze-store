import { ENV } from "~/environment";

/** The way in when Pocket ID is down. See ADR-0051. */
export const passwordSignIn = { isOpen: ENV.OPERATOR_PASSWORD_SIGN_IN };
