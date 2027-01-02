import { ENV } from "~/environment";
import { connect } from "./client";
import type { PocketId } from "./client";

export { Attempt } from "./client";
export type { PocketId, Visitor } from "./client";

/** The name of the sign-in in Medusa, and in the address of the login page. */
export const POCKET_ID = "pocket-id";

const { POCKET_ID_URL: url, POCKET_ID_CLIENT_ID: clientId, POCKET_ID_CLIENT_SECRET: secret } = ENV;

/** Absent in a development shop without Pocket ID. The Operators use a password there. */
export const pocketId: PocketId | undefined =
  url !== undefined && clientId !== undefined && secret !== undefined
    ? connect({ url, clientId, clientSecret: secret })
    : undefined;

/** An address of this server, as the browser of an Operator sees it. */
export const atMedusa = (path: `/${string}`): string => new URL(path, ENV.MEDUSA_URL).href;
