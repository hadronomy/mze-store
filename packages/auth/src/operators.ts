import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { jwtVerify } from "jose";
import { z } from "zod";

import { describeDevice } from "./devices";
import type { Send } from "./email/mail";
import { cancelMove, finishMoves, moveOf, startMove } from "./moving";
import type { Service } from "./moving";

/** `apps/medusa/src/account/service.ts` writes the same two names. Medusa cannot import this package. */
const ORDER = { issuer: "mze-commerce", audience: "mze-account", algorithms: ["HS256"] };

interface Passkey {
  readonly id: string;
  readonly name?: string | null;
  readonly createdAt?: Date | null;
}

const passkeysOf = ({ adapter }: Service, userId: string) =>
  adapter.findMany<Passkey>({ model: "passkey", where: [{ field: "userId", value: userId }] });

/**
 * What the shop may know about how a person enters.
 *
 * It has no token of a session, and no address on the internet: an Operator needs neither to help.
 */
async function describeAccount(context: Service, userId: string) {
  const { internalAdapter } = context;
  const user = await internalAdapter.findUserById(userId);
  if (user === null) {
    throw new APIError("NOT_FOUND", { code: "NO_ACCOUNT" });
  }
  const [providers, passkeys, sessions, move] = await Promise.all([
    internalAdapter.findAccounts(userId),
    passkeysOf(context, userId),
    internalAdapter.listSessions(userId, { onlyActiveSessions: true }),
    moveOf(context, userId),
  ]);

  return {
    email: user.email,
    since: user.createdAt,
    ways: [
      ...providers.map(({ id, providerId, createdAt }) => ({
        id,
        kind: "provider" as const,
        name: providerId,
        since: createdAt,
      })),
      ...passkeys.map(({ id, name, createdAt }) => ({
        id,
        kind: "passkey" as const,
        name: name ?? null,
        since: createdAt ?? null,
      })),
    ],
    devices: sessions
      .toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map(({ id, userAgent, updatedAt }) => ({
        id,
        ...describeDevice(userAgent ?? ""),
        used_at: updatedAt,
      })),
    move,
  };
}

/**
 * How commerce helps a person with their Account, for an Operator who may do it.
 *
 * Commerce decides who may, and keeps who did what. Here each request only shows that it comes from
 * commerce. Nothing here opens an Account: no Operator can enter as somebody else.
 */
export const operators = ({ key, send }: { readonly key: string; readonly send: Send }) => {
  const secret = new TextEncoder().encode(key);
  const use = [
    createAuthMiddleware(async ({ headers }) => {
      const token = headers?.get("authorization")?.replace(/^Bearer /u, "") ?? "";
      try {
        await jwtVerify(token, secret, { ...ORDER, requiredClaims: ["exp"], maxTokenAge: "1m" });
      } catch {
        throw new APIError("UNAUTHORIZED", { code: "NOT_COMMERCE" });
      }
    }),
  ];

  return {
    id: "operators",
    endpoints: {
      describeAccount: createAuthEndpoint(
        "/operators/accounts/:id",
        { method: "GET", use },
        async (ctx) => ctx.json(await describeAccount(ctx.context, ctx.params.id)),
      ),
      /** Closes one device, or all of them. */
      closeDevices: createAuthEndpoint(
        "/operators/accounts/:id/close",
        { method: "POST", use, body: z.object({ device: z.string().optional() }) },
        async (ctx) => {
          const { internalAdapter } = ctx.context;
          const { id } = ctx.params;
          const { device } = ctx.body;
          const sessions = await internalAdapter.listSessions(id);
          await internalAdapter.deleteSessions(
            sessions.flatMap((session) =>
              device === undefined || session.id === device ? [session.token] : [],
            ),
          );

          return ctx.json(await describeAccount(ctx.context, id));
        },
      ),
      /** Takes a provider or a passkey away. The Sign-in Code always stays. */
      removeWay: createAuthEndpoint(
        "/operators/accounts/:id/remove",
        { method: "POST", use, body: z.object({ way: z.string() }) },
        async (ctx) => {
          const { adapter, internalAdapter } = ctx.context;
          const { id } = ctx.params;
          const { way } = ctx.body;
          const [providers, passkeys] = await Promise.all([
            internalAdapter.findAccounts(id),
            passkeysOf(ctx.context, id),
          ]);
          if (providers.some((provider) => provider.id === way)) {
            await internalAdapter.deleteAccount(way);
          }
          if (passkeys.some((passkey) => passkey.id === way)) {
            await adapter.delete({ model: "passkey", where: [{ field: "id", value: way }] });
          }

          return ctx.json(await describeAccount(ctx.context, id));
        },
      ),
      startMove: createAuthEndpoint(
        "/operators/accounts/:id/move",
        {
          method: "POST",
          use,
          body: z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) }),
        },
        async (ctx) => {
          const { id } = ctx.params;
          await startMove(ctx.context, send, { userId: id, toEmail: ctx.body.email });

          return ctx.json(await describeAccount(ctx.context, id));
        },
      ),
      cancelMove: createAuthEndpoint(
        "/operators/accounts/:id/move/cancel",
        { method: "POST", use },
        async (ctx) => {
          const { id } = ctx.params;
          await cancelMove(ctx.context, id);

          return ctx.json(await describeAccount(ctx.context, id));
        },
      ),
      /**
       * Removes an Account with all that it has. The ways in, the devices and a move go with it.
       *
       * A second ask finds nothing, and that is a good answer too.
       */
      eraseAccount: createAuthEndpoint(
        "/operators/accounts/:id/erase",
        { method: "POST", use },
        async (ctx) => {
          const { adapter, internalAdapter } = ctx.context;
          const { id } = ctx.params;
          const user = await internalAdapter.findUserById(id);
          if (user !== null) {
            // A code that still waits names the mailbox, and no user owns it.
            await adapter.deleteMany({
              model: "verification",
              where: [{ field: "identifier", operator: "ends_with", value: `-otp-${user.email}` }],
            });
            for (const model of ["move", "passkey"]) {
              await adapter.deleteMany({ model, where: [{ field: "userId", value: id }] });
            }
            await internalAdapter.deleteUser(id);
          }

          return ctx.json({ erased: user !== null });
        },
      ),
      /** Commerce has the clock. It asks again and again, and a second ask does no harm. */
      finishMoves: createAuthEndpoint(
        "/operators/moves/finish",
        { method: "POST", use },
        async (ctx) => ctx.json({ accounts: await finishMoves(ctx.context, send) }),
      ),
    },
  } satisfies BetterAuthPlugin;
};
