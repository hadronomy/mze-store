import { signInButtons } from "@mze-store/auth/instance";
import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

/** The providers with a button, and which one this browser used last. */
export const getSignInButtons = createServerFn({ method: "GET" }).handler(() => {
  const last = getCookie("better-auth.last_used_login_method");

  return signInButtons().map(({ id, title }) => ({ id, title, isLastUsed: id === last }));
});
