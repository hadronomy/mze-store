import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";

type Claims = Readonly<Record<string, string | number | boolean>>;

const encode = (value: Claims) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The part of the Account service that Medusa sees: the public keys, and what the keys sign. */
export async function startAccounts() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const stranger = generateKeyPairSync("ed25519").privateKey;
  const keys = [{ ...publicKey.export({ format: "jwk" }), alg: "EdDSA", kid: "test" }];

  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ keys }));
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
    prove: signWith(privateKey),
    forge: signWith(stranger),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
