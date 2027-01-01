import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { z } from "@medusajs/framework/zod";

const ISSUER = process.env["POCKET_ID_URL"] ?? "";
const CLIENT = process.env["POCKET_ID_CLIENT_ID"] ?? "";

interface Visit {
  readonly subject: string;
  readonly provedAt: number;
  readonly asked: URLSearchParams;
}

const encode = (value: Readonly<Record<string, string | number | null>>) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** The part of OpenID Connect that Pocket ID speaks, without the page with the passkey. */
export async function startPocketId() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const visits = new Map<string, Visit>();

  const tokenFor = ({ subject, provedAt, asked }: Visit) => {
    const now = Math.floor(Date.now() / 1000);
    const content = [
      encode({ alg: "RS256", typ: "JWT", kid: "test" }),
      encode({
        iss: ISSUER,
        aud: CLIENT,
        sub: subject,
        iat: now,
        exp: now + 60,
        auth_time: Math.floor(provedAt / 1000),
        nonce: asked.get("nonce"),
      }),
    ].join(".");
    return `${content}.${sign("sha256", Buffer.from(content), privateKey).toString("base64url")}`;
  };

  const answer = (path: string, body: URLSearchParams): [status: number, body: object] => {
    if (path === "/.well-known/openid-configuration") {
      return [
        200,
        {
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/authorize`,
          token_endpoint: `${ISSUER}/token`,
          jwks_uri: `${ISSUER}/jwks`,
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
          id_token_signing_alg_values_supported: ["RS256"],
        },
      ];
    }
    if (path === "/jwks") {
      return [200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test", use: "sig" }] }];
    }
    const visit = visits.get(body.get("code") ?? "");
    visits.delete(body.get("code") ?? "");
    const challenge = createHash("sha256")
      .update(body.get("code_verifier") ?? "")
      .digest("base64url");
    return visit?.asked.get("code_challenge") === challenge &&
      visit.asked.get("redirect_uri") === body.get("redirect_uri")
      ? [200, { access_token: "test", token_type: "Bearer", id_token: tokenFor(visit) }]
      : [400, { error: "invalid_grant" }];
  };

  const server = createServer((request, response) => {
    void text(request).then((body) => {
      const [status, content] = answer(request.url ?? "", new URLSearchParams(body));
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(content));
    });
  }).listen(Number(new URL(ISSUER).port), "127.0.0.1");
  await once(server, "listening");

  return {
    /** The person uses their passkey. Gives the address to which Pocket ID sends the browser back. */
    use: (location: string, subject: string, provedAt: number = Date.now()): URL => {
      const asked = new URL(location).searchParams;
      const code = randomUUID();
      visits.set(code, { subject, provedAt, asked });
      const back = new URL(asked.get("redirect_uri") ?? "");
      back.search = new URLSearchParams({ code, state: asked.get("state") ?? "" }).toString();
      return back;
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const Asked = z.object({ location: z.url() });
const Came = z.object({ token: z.string() });

/** The browser of one person: it keeps its cookie, and goes to Pocket ID and back. */
export function openBrowser(
  baseURL: string | undefined,
  pocketId: Awaited<ReturnType<typeof startPocketId>>,
) {
  let cookie = "";
  const go = (path: string, options?: RequestInit) => fetch(`${baseURL}${path}`, options);
  const headers = () => ({ headers: { cookie } });

  return {
    headers,
    /** Gives the status of the answer. Somebody whom the shop does not know gets 401. */
    signIn: async (subject: string): Promise<number> => {
      const asked = await go("/auth/user/pocket-id", { method: "POST" });
      const back = pocketId.use(Asked.parse(await asked.json()).location, subject);
      const came = await go(`/auth/user/pocket-id/callback${back.search}`);
      if (!came.ok) {
        return came.status;
      }
      const session = await go("/auth/session", {
        method: "POST",
        headers: { authorization: `Bearer ${Came.parse(await came.json()).token}` },
      });
      cookie = session.headers.get("set-cookie")?.split(";")[0] ?? "";
      return session.status;
    },
    /** Uses the passkey again, and gives the page that the small window shows. */
    prove: async (subject: string, provedAt?: number): Promise<string> => {
      const sent = await go("/admin/access/proof", { ...headers(), redirect: "manual" });
      const back = pocketId.use(sent.headers.get("location") ?? "", subject, provedAt);
      return (await go(`${back.pathname}${back.search}`, headers())).text();
    },
  };
}
