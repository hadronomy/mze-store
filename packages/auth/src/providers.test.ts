import { createEmulator } from "emulate";
import type { Emulator } from "emulate";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { z } from "zod";

import type { Mail } from "./email/mail";
import { createAuth } from "./index";
import { CODE_NEEDED } from "./joining";
import { Claims } from "./provider";
import { providers } from "./providers";

const Session = z.looseObject({
  user: z.looseObject({ id: z.string(), email: z.string(), emailVerified: z.boolean() }),
});
const Redirect = z.looseObject({ url: z.url() });

const baseURL = "http://localhost:3000";
const people = {
  gmail: "marta@gmail.com",
  organisation: "luis@florsol.example",
  outside: "nuria@example.com",
} as const;

/** The real Google cannot run in a test, so a local one speaks the same protocol. */
let google: Emulator;
beforeAll(async () => {
  google = await createEmulator({
    service: "google",
    port: 0,
    seed: {
      google: {
        users: [
          { email: people.gmail, name: "Marta" },
          { email: people.organisation, name: "Luis", hd: "florsol.example" },
          // The local Google makes up an organisation unless it gets an empty one.
          { email: people.outside, name: "Nuria", hd: "" },
        ],
      },
    },
  });
});
afterAll(() => google.close());

/** A browser that keeps its cookies, in front of one shop. */
function browser(auth: ReturnType<typeof createAuth>) {
  const cookies = new Map<string, string>();

  const ask = async (path: string, body?: Readonly<Record<string, string>>) => {
    const response = await auth.handler(
      new Request(new URL(path, `${baseURL}/api/auth/`), {
        headers: {
          cookie: Array.from(cookies, (pair) => pair.join("=")).join("; "),
          origin: baseURL,
          ...(body && { "content-type": "application/json" }),
        },
        ...(body && { method: "POST", body: JSON.stringify(body) }),
      }),
    );
    for (const line of response.headers.getSetCookie()) {
      const [name = "", ...value] = (line.split(";", 1)[0] ?? "").split("=");
      cookies.set(name, value.join("="));
    }
    return response;
  };

  /** Goes to Google, picks a person there, and comes back. Gives the page where that ends. */
  const throughGoogle = async (start: "sign-in/social" | "link-social", email: string) => {
    const answer = await ask(start, {
      provider: "google",
      callbackURL: "/account",
      errorCallbackURL: "/login",
    });
    const { url } = Redirect.parse(await answer.json());
    const asked = new URL(url).searchParams;
    const chosen = await fetch(new URL("/o/oauth2/v2/auth/callback", url), {
      method: "POST",
      redirect: "manual",
      body: new URLSearchParams({ ...Object.fromEntries(asked), email }),
    });
    const back = await ask(chosen.headers.get("location") ?? "");
    return back.headers.get("location");
  };

  const session = async () =>
    Session.nullable().parse(await (await ask("get-session")).json())?.user;

  return { ask, throughGoogle, session };
}

describe("sign-in with Google", () => {
  let inbox: Array<Mail>;
  let auth: ReturnType<typeof createAuth>;
  beforeEach(() => {
    inbox = [];
    auth = createAuth({
      secret: "test-secret-with-at-least-32-characters",
      baseURL,
      trustedOrigins: [baseURL],
      send: async (mail) => void inbox.push(mail),
      count: async () => 1,
      serviceKey: "test-service-key-with-32-characters",
      addressHeader: "x-forwarded-for",
      providers: providers.map((provider) => ({
        ...provider,
        issuer: google.url,
        clientId: "shop.apps.googleusercontent.com",
        clientSecret: "a-secret",
      })),
    });
  });

  /** Opens the Account of a mailbox with a Sign-in Code, in this browser. */
  const withCode = async ({ ask, session }: ReturnType<typeof browser>, email: string) => {
    await ask("email-otp/send-verification-otp", { email, type: "sign-in" });
    await ask("sign-in/email-otp", { email, otp: inbox.at(-1)?.text.match(/\d{6}/)?.[0] ?? "" });
    return session();
  };

  test.each([people.gmail, people.organisation])(
    "%s gets an Account at once, with a proven email",
    async (email) => {
      const { throughGoogle, session } = browser(auth);

      expect(await throughGoogle("sign-in/social", email)).toBe("/account");
      expect(await session()).toMatchObject({ email, emailVerified: true });
      expect(inbox).toEqual([]);
    },
  );

  test("the shop keeps no token of Google, also after the next sign-in", async () => {
    const { throughGoogle, session } = browser(auth);
    await throughGoogle("sign-in/social", people.gmail);
    await throughGoogle("sign-in/social", people.gmail);

    const { internalAdapter } = await auth.$context;
    expect(await internalAdapter.findAccounts((await session())?.id ?? "")).toMatchObject([
      { providerId: "google", accessToken: null, refreshToken: null, idToken: null },
    ]);
  });

  test("a mailbox that Google runs joins the Account that exists", async () => {
    const before = await withCode(browser(auth), people.gmail);
    const { throughGoogle, session } = browser(auth);

    expect(await throughGoogle("sign-in/social", people.gmail)).toBe("/account");
    expect(await session()).toMatchObject({ id: before?.id });
  });

  test("another mailbox makes no Account, and asks for a code", async () => {
    const { throughGoogle, session } = browser(auth);

    expect(await throughGoogle("sign-in/social", people.outside)).toContain(
      `/login?error=${CODE_NEEDED}`,
    );
    expect(await session()).toBeUndefined();
  });

  test("another mailbox does not open the Account that exists", async () => {
    await withCode(browser(auth), people.outside);
    const { throughGoogle, session } = browser(auth);

    expect(await throughGoogle("sign-in/social", people.outside)).toContain(
      `/login?error=${CODE_NEEDED}`,
    );
    expect(await session()).toBeUndefined();
  });

  test("after one code, Google opens the same Account without a question", async () => {
    const first = browser(auth);
    const user = await withCode(first, people.outside);
    expect(await first.throughGoogle("link-social", people.outside)).toBe("/account");

    const later = browser(auth);
    expect(await later.throughGoogle("sign-in/social", people.outside)).toBe("/account");
    expect(await later.session()).toMatchObject({ id: user?.id });
  });

  test("a browser that the Account did not know sends one email, and only the first time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const home = browser(auth);
    await home.throughGoogle("sign-in/social", people.gmail);
    vi.advanceTimersByTime(5 * 60 * 1000);

    const elsewhere = browser(auth);
    await elsewhere.throughGoogle("sign-in/social", people.gmail);
    expect(inbox).toMatchObject([
      { to: people.gmail, subject: "Nuevo acceso a tu cuenta de MIZONA ECOLÓGICA" },
    ]);

    await elsewhere.throughGoogle("sign-in/social", people.gmail);
    await home.throughGoogle("sign-in/social", people.gmail);
    vi.useRealTimers();
    expect(inbox).toHaveLength(1);
  });

  test("a person in one Account cannot add the Google of another mailbox", async () => {
    const mine = browser(auth);
    await withCode(mine, people.outside);

    expect(await mine.throughGoogle("link-social", people.gmail)).toContain("/login?error=");
  });
});

test.each([
  [{ email: "marta@gmail.com" }, true],
  [{ email: "Marta@GMAIL.com", email_verified: true }, true],
  [{ email: "luis@florsol.example", email_verified: true, hd: "florsol.example" }, true],
  [{ email: "luis@florsol.example", email_verified: false, hd: "florsol.example" }, false],
  [{ email: "nuria@example.com", email_verified: true }, false],
  [{ email: "nuria@gmail.com.example.com", email_verified: true }, false],
])("Google vouches for %o: %s", (claims, answer) => {
  expect(providers[0].vouches(Claims.parse(claims))).toBe(answer);
});
