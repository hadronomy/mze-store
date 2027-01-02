import { createLocalJWKSet, decodeJwt, jwtVerify } from "jose";
import { expect, test, vi } from "vite-plus/test";
import { z } from "zod";

import { nameDevice } from "./devices";
import type { Mail } from "./email/mail";
import { createAuth } from "./index";

const baseURL = "http://localhost:3000";

const Session = z.looseObject({
  user: z.looseObject({ email: z.email(), emailVerified: z.boolean() }),
});
const Refusal = z.looseObject({ code: z.string() });

/** Counts as Redis does, but never forgets. */
function counter() {
  const counts = new Map<string, number>();

  return async (key: string) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  };
}

function shop() {
  const inbox: Array<Mail> = [];
  const auth = createAuth({
    secret: "test-secret-with-at-least-32-characters",
    baseURL,
    trustedOrigins: [baseURL],
    send: async (mail) => void inbox.push(mail),
    count: counter(),
    addressHeader: "x-forwarded-for",
    providers: [],
  });
  // Each request comes from another computer, unless a test says which one.
  let computers = 0;
  const post = (path: string, body: Readonly<Record<string, string>>, computer?: string) =>
    auth.handler(
      new Request(`${baseURL}/api/auth/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": computer ?? `203.0.113.${(computers += 1)}`,
        },
        body: JSON.stringify(body),
      }),
    );

  return {
    auth,
    inbox,
    post,
    askFor: (email: string, computer?: string) =>
      post("email-otp/send-verification-otp", { email, type: "sign-in" }, computer),
    enter: (email: string, otp: string) => post("sign-in/email-otp", { email, otp }),
    lastCode: () => /\b\d{6}\b/.exec(inbox.at(-1)?.text ?? "")?.[0] ?? "no code",
  };
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ");

const refusal = async (response: Response) => Refusal.parse(await response.json()).code;

test("a code opens a new Account whose email is proven", async () => {
  const { auth, askFor, enter, lastCode, inbox } = shop();

  expect((await askFor("ana@example.com")).status).toBe(200);
  expect(inbox[0]).toMatchObject({
    to: "ana@example.com",
    subject: `${lastCode()} es tu código para entrar en MIZONA ECOLÓGICA`,
  });
  const entered = await enter("ana@example.com", lastCode());
  expect(entered.status).toBe(200);

  const cookie = cookiesOf(entered);
  const session = await auth.handler(
    new Request(`${baseURL}/api/auth/get-session`, { headers: { cookie } }),
  );
  expect(Session.parse(await session.json()).user).toMatchObject({
    email: "ana@example.com",
    emailVerified: true,
  });
});

test("a code works once", async () => {
  const { askFor, enter, lastCode } = shop();
  await askFor("ana@example.com");

  expect((await enter("ana@example.com", lastCode())).status).toBe(200);
  expect(await refusal(await enter("ana@example.com", lastCode()))).toBe("INVALID_OTP");
});

test("three wrong tries end a code, also for the right one after them", async () => {
  const { askFor, enter, lastCode } = shop();
  await askFor("ana@example.com");
  const wrong = lastCode() === "000000" ? "000001" : "000000";

  for (const _ of [1, 2, 3]) {
    expect((await enter("ana@example.com", wrong)).ok).toBe(false);
  }
  expect((await enter("ana@example.com", lastCode())).ok).toBe(false);
});

test("one mailbox gets five codes an hour, from any number of computers", async () => {
  const { askFor, enter, lastCode, inbox } = shop();
  for (const _ of [1, 2, 3, 4, 5]) {
    expect((await askFor("ana@example.com")).status).toBe(200);
  }

  const sixth = await askFor(" Ana@Example.com ");
  expect(sixth.status).toBe(429);
  expect(await refusal(sixth)).toBe("TOO_MANY_CODES");
  expect(inbox).toHaveLength(5);
  // The refusal did not touch the last code.
  expect((await enter("ana@example.com", lastCode())).status).toBe(200);
  expect((await askFor("luis@example.com")).status).toBe(200);
});

test("one computer cannot ask for codes without end", async () => {
  const { askFor } = shop();
  const statuses = [];
  for (const name of ["ana", "luis", "nuria", "marta"]) {
    statuses.push((await askFor(`${name}@example.com`, "198.51.100.7")).status);
  }

  expect(statuses).toEqual([200, 200, 200, 429]);
});

test("the counter never sees an email address", async () => {
  const keys: Array<string> = [];
  const auth = createAuth({
    secret: "test-secret-with-at-least-32-characters",
    baseURL,
    trustedOrigins: [baseURL],
    send: async () => {},
    count: async (key) => keys.push(key),
    addressHeader: "x-forwarded-for",
    providers: [],
  });
  await auth.api.sendVerificationOTP({ body: { email: "ana@example.com", type: "sign-in" } });

  expect(keys).toHaveLength(1);
  expect(keys.join()).not.toContain("ana");
});

test.each([
  ["sign-up/email", { email: "ana@example.com", name: "Ana", password: "a-long-password" }],
  ["sign-in/email", { email: "ana@example.com", password: "a-long-password" }],
  ["email-otp/request-password-reset", { email: "ana@example.com" }],
  ["email-otp/send-verification-otp", { email: "ana@example.com", type: "forget-password" }],
])("no password goes in through %s", async (path, body) => {
  const { post, inbox } = shop();

  expect((await post(path, body)).ok).toBe(false);
  expect(inbox).toEqual([]);
});

test("a passkey is for the person who is in, and carries the brand and the email", async () => {
  const { auth, askFor, enter, lastCode } = shop();
  const options = (cookie: string) =>
    auth.handler(
      new Request(`${baseURL}/api/auth/passkey/generate-register-options`, { headers: { cookie } }),
    );
  expect((await options("")).status).toBe(401);

  await askFor("ana@example.com");
  const allowed = await options(cookiesOf(await enter("ana@example.com", lastCode())));
  expect(await allowed.json()).toMatchObject({
    rp: { id: "localhost", name: "MIZONA ECOLÓGICA" },
    user: { name: "ana@example.com" },
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
});

test("an hour after the sign-in, a session cannot add a passkey", async () => {
  vi.useFakeTimers();
  const { auth, askFor, enter, lastCode } = shop();
  await askFor("ana@example.com");
  const cookie = cookiesOf(await enter("ana@example.com", lastCode()));
  vi.advanceTimersByTime(61 * 60 * 1000);

  const response = await auth.handler(
    new Request(`${baseURL}/api/auth/passkey/generate-register-options`, { headers: { cookie } }),
  );
  vi.useRealTimers();
  expect(await refusal(response)).toBe("SESSION_NOT_FRESH");
});

test("the proof for commerce lives one minute, and a browser cannot ask for it", async () => {
  const { auth, askFor, enter, lastCode } = shop();
  await askFor("ana@example.com");
  const headers = new Headers({
    cookie: cookiesOf(await enter("ana@example.com", lastCode())),
  });

  const { token } = await auth.api.getToken({ headers });
  const keys = createLocalJWKSet(await auth.api.getJwks());
  const { payload } = await jwtVerify(token, keys, {
    issuer: "mze-account",
    audience: "mze-commerce",
  });
  expect(payload).toMatchObject({ email: "ana@example.com", email_verified: true });
  expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(60);

  const asked = await auth.handler(new Request(`${baseURL}/api/auth/token`, { headers }));
  expect(asked.status).toBe(404);
  const session = await auth.handler(new Request(`${baseURL}/api/auth/get-session`, { headers }));
  expect(session.headers.has("set-auth-jwt")).toBe(false);
});

test("an Account moves to a new email with a code from each mailbox", async () => {
  const { auth, askFor, enter, lastCode, inbox, post } = shop();
  await askFor("ana@example.com");
  const cookie = cookiesOf(await enter("ana@example.com", lastCode()));
  const act = (path: string, body: Readonly<Record<string, string>>) =>
    auth.handler(
      new Request(`${baseURL}/api/auth/email-otp/${path}`, {
        method: "POST",
        headers: { cookie, origin: baseURL, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const newEmail = "ana.perez@example.com";

  // The letter says “somebody is in your Account”, so a stranger cannot make the shop send it.
  const own = { email: "ana@example.com", type: "email-verification" };
  const sent = inbox.length;
  expect((await post("email-otp/send-verification-otp", own)).status).toBe(401);
  expect((await act("send-verification-otp", { ...own, email: "luis@example.com" })).status).toBe(
    401,
  );
  expect(inbox).toHaveLength(sent);

  // Without the mailbox of now, nobody can even ask.
  expect((await act("request-email-change", { newEmail })).ok).toBe(false);
  await act("send-verification-otp", own);
  expect(inbox.at(-1)).toMatchObject({ to: "ana@example.com" });
  expect(inbox.at(-1)?.text).toContain("Otra persona ha entrado en tu cuenta");

  expect((await act("request-email-change", { newEmail, otp: lastCode() })).status).toBe(200);
  expect(inbox.at(-1)).toMatchObject({ to: newEmail });
  const changed = await act("change-email", { newEmail, otp: lastCode() });
  expect(changed.status).toBe(200);

  const headers = new Headers({ cookie: cookiesOf(changed) });
  const { token } = await auth.api.getToken({ headers });
  expect(decodeJwt(token)).toMatchObject({ email: newEmail, email_verified: true });
});

test.each([
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1",
    "Safari en iOS",
  ],
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    "Chrome en Windows",
  ],
  ["", "un navegador que no conocemos"],
])("names a device in words: %s", (userAgent, name) => {
  expect(nameDevice(userAgent)).toBe(name);
});
