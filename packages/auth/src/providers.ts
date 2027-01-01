import { Provider } from "./provider";

/**
 * The ways in beside the Sign-in Code, in the order of the buttons.
 *
 * A new one is an entry here and two settings in the schemas. Without its settings it has no button.
 */
export const providers = [
  Provider.oidc({
    id: "google",
    title: "Google",
    secrets: "GOOGLE",
    issuer: "https://accounts.google.com",
    // https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
    vouches: ({ email, email_verified: isVerified, hd }) =>
      email.endsWith("@gmail.com") || (isVerified === true && hd !== undefined),
  }),
] as const;
