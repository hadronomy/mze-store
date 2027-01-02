import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

type Claims = Readonly<Record<string, string | number | boolean>>;

const encode = (value: Claims) => Buffer.from(JSON.stringify(value)).toString("base64url");

export interface Asked {
  readonly path: string;
  readonly body: string;
}

/** Whether Medusa signed this request with the key that both services have. */
const isFromMedusa = (authorization = "") => {
  const [head, claims, signature] = authorization.replace("Bearer ", "").split(".");

  return (
    signature ===
    createHmac("sha256", process.env["ACCOUNT_SERVICE_KEY"] ?? "")
      .update(`${head}.${claims}`)
      .digest("base64url")
  );
};

/** The part of the Account service that Medusa sees: the public keys, and the help for an Operator. */
export async function startAccounts() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const stranger = generateKeyPairSync("ed25519").privateKey;
  const keys = [{ ...publicKey.export({ format: "jwk" }), alg: "EdDSA", kid: "test" }];

  const asked: Array<Asked> = [];
  let answer: readonly [status: number, body: string] = [404, "{}"];

  const reply = async (request: IncomingMessage, response: ServerResponse) => {
    const [, path] = request.url?.split("/api/auth/operators/") ?? [];
    if (path !== undefined) {
      asked.push({ path, body: await text(request) });
    }
    const [status, body] =
      path === undefined
        ? [200, JSON.stringify({ keys })]
        : isFromMedusa(request.headers.authorization)
          ? answer
          : [401, "{}"];
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(body);
  };
  const server = createServer((request, response) => {
    void reply(request, response);
  }).listen(Number(new URL(process.env["ACCOUNT_SERVICE_URL"] ?? "").port), "127.0.0.1");
  await once(server, "listening");

  const signWith = (key: typeof privateKey) => (claims: Claims) => {
    const now = Math.floor(Date.now() / 1000);
    const content = [
      encode({ alg: "EdDSA", kid: "test" }),
      encode({
        iss: "mze-account",
        aud: "mze-commerce",
        iat: now,
        exp: now + 60,
        email_verified: true,
        ...claims,
      }),
    ].join(".");

    return `${content}.${sign(null, Buffer.from(content), key).toString("base64url")}`;
  };

  return {
    /** What Medusa asked for an Operator. */
    asked,
    /** What the Account service says to an Operator from now on. */
    say: (status: number, body: string) => {
      answer = [status, body];
    },
    prove: signWith(privateKey),
    forge: signWith(stranger),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
