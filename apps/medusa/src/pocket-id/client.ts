import { z } from "@medusajs/framework/zod";
import type { Configuration } from "openid-client";

export interface Connection {
  readonly url: string;
  readonly clientId: string;
  readonly clientSecret: string;
}

/** What we must remember while the person is at Pocket ID. Nobody but our server can see it. */
export const Attempt = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  redirectUri: z.string(),
  startedAt: z.number(),
});
export type Attempt = z.infer<typeof Attempt>;

/** What Pocket ID says about the person who came back. */
export interface Visitor {
  /** Never changes, and is the `externalId` of the same person in SCIM. */
  readonly subject: string;
  /** When they last used their passkey, in epoch milliseconds. */
  readonly provedAt: number;
}

export interface PocketId {
  /** Where to send the browser. With `again`, a person who is signed in must use the passkey too. */
  readonly ask: (where: {
    readonly redirectUri: string;
    readonly again?: boolean;
  }) => Promise<{ readonly location: string; readonly attempt: Attempt }>;
  /** Checks what the browser brought back. It throws when one part does not fit. */
  readonly answer: (query: Readonly<Record<string, string>>, attempt: Attempt) => Promise<Visitor>;
}

const AT_HOME = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Speaks OpenID Connect with one Pocket ID. It reads the addresses of the server at the first use, and keeps them. */
export function connect({ url, clientId, clientSecret }: Connection): PocketId {
  const server = new URL(url);
  let found: Promise<Configuration> | undefined;

  const discover = async () => {
    const oidc = await import("openid-client");
    return oidc.discovery(server, clientId, clientSecret, undefined, {
      // Without TLS, somebody between us and the server can read the sign-in.
      execute: AT_HOME.has(server.hostname) ? [oidc.allowInsecureRequests] : [],
    });
  };
  const configuration = async () => {
    found ??= discover();
    try {
      return await found;
    } catch (error) {
      // Pocket ID can be away when Medusa starts. The next person tries again.
      found = undefined;
      throw error;
    }
  };

  return {
    ask: async ({ redirectUri, again = false }) => {
      const oidc = await import("openid-client");
      const attempt: Attempt = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
        redirectUri,
        startedAt: Date.now(),
      };
      const location = oidc.buildAuthorizationUrl(await configuration(), {
        redirect_uri: redirectUri,
        scope: "openid profile email",
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
        code_challenge_method: "S256",
        ...(again && { prompt: "login", max_age: "0" }),
      });

      return { location: location.href, attempt };
    },

    answer: async (query, attempt) => {
      const oidc = await import("openid-client");
      const back = new URL(attempt.redirectUri);
      back.search = new URLSearchParams(query).toString();
      const tokens = await oidc.authorizationCodeGrant(await configuration(), back, {
        expectedState: attempt.state,
        expectedNonce: attempt.nonce,
        pkceCodeVerifier: attempt.verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) {
        throw new Error("Pocket ID did not say who came back.");
      }

      return { subject: claims.sub, provedAt: (claims.auth_time ?? 0) * 1000 };
    },
  };
}
