import { createHash } from "node:crypto";

import Bowser from "bowser";
import { createAuthMiddleware } from "better-auth/api";

import { writeNewDevice } from "./email/letters";
import type { Send } from "./email/mail";

const YEAR = 60 * 60 * 24 * 365;

/** A family shares one computer, and a cookie has little room. */
const MOST_ACCOUNTS = 8;

/** The first entry of a new Account is news to nobody. */
const JUST_MADE_MS = 60 * 1000;

const markOf = (userId: string) =>
  createHash("sha256").update(userId).digest("base64url").slice(0, 16);

/** A browser can lie here, so nothing but words and pictures depends on it. */
export function describeDevice(userAgent: string) {
  const { browser, os, platform } = Bowser.parse(userAgent || " ");

  return {
    // Bowser gives an empty name to what it does not know.
    browser: browser.name || null,
    system: os.name || null,
    is_phone: platform.type === "mobile",
  };
}

/** Such as “Safari en iOS”. */
export function nameDevice(userAgent: string): string {
  const { browser, system } = describeDevice(userAgent);

  return browser && system ? `${browser} en ${system}` : "un navegador que no conocemos";
}

/**
 * Writes to a person when their Account opens in a browser for the first time.
 *
 * The browser keeps a signed list of the Accounts that it opened, so nobody can write themselves
 * into it. An entry with a code sends nothing, because the email with the code already said it.
 */
export const noticeNewDevice = (send: Send) =>
  createAuthMiddleware(async (ctx) => {
    const entered = ctx.context.newSession;
    if (!entered) {
      return;
    }
    const { user, session } = entered;
    const cookie = ctx.context.createAuthCookie("known_accounts", { maxAge: YEAR });
    const known = (await ctx.getSignedCookie(cookie.name, ctx.context.secret)) || "";
    const marks = known.split(".").filter((mark) => mark !== "");
    const mark = markOf(user.id);
    if (marks.includes(mark)) {
      return;
    }
    await ctx.setSignedCookie(
      cookie.name,
      [mark, ...marks].slice(0, MOST_ACCOUNTS).join("."),
      ctx.context.secret,
      cookie.attributes,
    );
    const isNewAccount = session.createdAt.getTime() - user.createdAt.getTime() < JUST_MADE_MS;
    if (isNewAccount || ctx.path === "/sign-in/email-otp") {
      return;
    }
    const letter = writeNewDevice(nameDevice(session.userAgent ?? ""), session.createdAt);
    await ctx.context.runInBackgroundOrAwait(send({ to: user.email, ...letter }));
  });
