import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { ENV } from "~/environment";

/** `packages/auth/src/operators.ts` reads the same two names. That package is ESM, so nothing here can import it. */
const ORDER = { issuer: "mze-commerce", audience: "mze-account" };

/** The admin waits for it, and a Customer page without the card is better than a slow one. */
const PATIENCE_MS = 5000;

const Moment = z.iso.datetime();

const Account = z.object({
  email: z.string(),
  since: Moment,
  ways: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["provider", "passkey"]),
      name: z.string().nullable(),
      since: Moment.nullable(),
    }),
  ),
  devices: z.array(
    z.object({
      id: z.string(),
      browser: z.string().nullable(),
      system: z.string().nullable(),
      is_phone: z.boolean(),
      used_at: Moment,
    }),
  ),
  move: z
    .object({
      email: z.string(),
      due_at: Moment,
      state: z.enum(["asked", "confirmed", "stopped"]),
    })
    .nullable(),
});

const Finished = z.object({ accounts: z.array(z.object({ id: z.string(), email: z.string() })) });
const Erased = z.object({ erased: z.boolean() });
const Refusal = z.object({ code: z.string() });

/** What an Operator can do for a person with an Account. */
export type Help =
  | { readonly does: "close"; readonly device?: string }
  | { readonly does: "remove"; readonly way: string }
  | { readonly does: "move"; readonly email: string }
  | { readonly does: "move/cancel" };

const silence = () =>
  new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    "Nothing changed. The Account service does not answer. Try again in a minute.",
  );

const refusals = new Map([
  [
    "NO_ACCOUNT",
    { type: MedusaError.Types.NOT_FOUND, message: "This Account does not exist any more." },
  ],
  [
    "EMAIL_TAKEN",
    { type: MedusaError.Types.DUPLICATE_ERROR, message: "Another Account already has this email." },
  ],
]);

async function ask<Answer>(
  path: string,
  answer: z.ZodType<Answer>,
  body?: Readonly<Record<string, string | undefined>>,
) {
  const { SignJWT } = await import("jose");
  const token = await new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ORDER.issuer)
    .setAudience(ORDER.audience)
    .setIssuedAt()
    .setExpirationTime("1m")
    .sign(new TextEncoder().encode(ENV.ACCOUNT_SERVICE_KEY));

  let response: Response;
  let content;
  try {
    response = await fetch(new URL(`/api/auth/operators/${path}`, ENV.ACCOUNT_SERVICE_URL), {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      signal: AbortSignal.timeout(PATIENCE_MS),
      ...(body && { body: JSON.stringify(body) }),
    });
    content = await response.json();
  } catch {
    throw silence();
  }
  const good = answer.safeParse(content);
  if (response.ok && good.success) {
    return good.data;
  }
  const refusal = refusals.get(Refusal.safeParse(content).data?.code ?? "");
  throw refusal ? new MedusaError(refusal.type, refusal.message) : silence();
}

const pathOf = (accountId: string) => `accounts/${encodeURIComponent(accountId)}`;

/** How a person enters, and where their Account is open. */
export const readAccount = (accountId: string) => ask(pathOf(accountId), Account);

/** Does one thing for a person, and gives the Account as it is after that. */
export const helpAccount = (accountId: string, { does, ...rest }: Help) =>
  ask(`${pathOf(accountId)}/${does}`, Account, rest);

/** Ends the moves that waited long enough, and gives the Accounts that have a new email now. */
export const finishMoves = async () => (await ask("moves/finish", Finished, {})).accounts;

/** Removes an Account for good. One that is gone already is a good answer too. */
export const eraseAccount = async (accountId: string): Promise<void> => {
  await ask(`${pathOf(accountId)}/erase`, Erased, {});
};
