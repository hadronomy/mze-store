import type { AuthContext, BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { signJWT, verifyJWT } from "better-auth/crypto";
import { z } from "zod";

import { writeMoveDone, writeMoveQuestion, writeMoveWarning } from "./email/letters";
import type { Send } from "./email/mail";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The mailbox of before has this long to stop a move. */
const WAIT_MS = 3 * DAY_MS;

/** Then a question without an answer ends, and so does the memory of a move that somebody stopped. */
const LIFE_MS = 7 * DAY_MS;

/** The parts of Better Auth that work on an Account. */
export type Service = Pick<
  AuthContext,
  "adapter" | "internalAdapter" | "baseURL" | "secret" | "logger" | "runInBackgroundOrAwait"
>;

/**
 * An Account on its way to another email, because its person lost the mailbox of before.
 *
 * An Operator asks for it. The new mailbox must confirm, and the one of before can stop it.
 */
export interface Move {
  readonly id: string;
  readonly userId: string;
  readonly fromEmail: string;
  readonly toEmail: string;
  readonly askedAt: Date;
  readonly confirmedAt?: Date | null;
  readonly stoppedAt?: Date | null;
}

const Answer = z.object({ move: z.string(), does: z.enum(["confirm", "stop"]) });
export type MoveAnswer = z.infer<typeof Answer>["does"];

const dueAt = ({ askedAt }: Move) => new Date(askedAt.getTime() + WAIT_MS);
const isOver = ({ askedAt }: Move) => Date.now() - askedAt.getTime() > LIFE_MS;

const find = ({ adapter }: Service, field: "id" | "userId", value: string) =>
  adapter.findOne<Move>({ model: "move", where: [{ field, value }] });

const drop = async ({ adapter }: Service, { id }: Move) => {
  await adapter.delete({ model: "move", where: [{ field: "id", value: id }] });
};

const update = async (
  { adapter }: Service,
  { id }: Move,
  change: Partial<Pick<Move, "confirmedAt" | "stoppedAt">>,
) => {
  await adapter.update({ model: "move", where: [{ field: "id", value: id }], update: change });
};

/** The move of an Account that a person should know about, if there is one. */
export async function moveOf(context: Service, userId: string) {
  const move = await find(context, "userId", userId);
  if (move === null || (isOver(move) && !move.confirmedAt)) {
    return null;
  }

  return {
    email: move.toEmail,
    due_at: dueAt(move),
    state: move.stoppedAt ? "stopped" : move.confirmedAt ? "confirmed" : "asked",
  } as const;
}

/** Starts a move. Both mailboxes hear of it, and nothing changes yet. */
export async function startMove(
  context: Service,
  send: Send,
  { userId, toEmail }: Pick<Move, "userId" | "toEmail">,
): Promise<void> {
  const { adapter, internalAdapter, baseURL, secret } = context;
  const user = await internalAdapter.findUserById(userId);
  if (user === null) {
    throw new APIError("NOT_FOUND", { code: "NO_ACCOUNT" });
  }
  if ((await internalAdapter.findUserByEmail(toEmail)) !== null) {
    throw new APIError("CONFLICT", { code: "EMAIL_TAKEN" });
  }
  const before = await find(context, "userId", userId);
  if (before !== null) {
    await drop(context, before);
  }
  const move = await adapter.create<Omit<Move, "id">, Move>({
    model: "move",
    data: { userId, fromEmail: user.email, toEmail, askedAt: new Date() },
  });
  const pageThat = async (does: MoveAnswer) => {
    const token = await signJWT({ move: move.id, does }, secret, LIFE_MS / 1000);

    return new URL(`/correo?${new URLSearchParams({ [does]: token })}`, baseURL).href;
  };
  try {
    await send({ to: user.email, ...writeMoveWarning(dueAt(move), await pageThat("stop")) });
    await send({ to: toEmail, ...writeMoveQuestion(dueAt(move), await pageThat("confirm")) });
  } catch (error) {
    // Without both letters nobody could stop it, or nobody could confirm it.
    await drop(context, move);
    throw error;
  }
}

/** An Operator takes the move back. */
export async function cancelMove(context: Service, userId: string): Promise<void> {
  const move = await find(context, "userId", userId);
  if (move !== null) {
    await drop(context, move);
  }
}

/**
 * Ends every move whose wait is over, and gives the Accounts that have a new email now.
 *
 * Whoever has the mailbox of before loses every way that came with it: the devices, and the
 * providers. A passkey stays, because it can be all that the person has left. The shop sees each
 * one, and can take it away.
 */
export async function finishMoves(context: Service, send: Send) {
  const { adapter, internalAdapter, logger } = context;
  const moves = await adapter.findMany<Move>({ model: "move" });
  const finished: Array<{ readonly id: string; readonly email: string }> = [];

  for (const move of moves) {
    const isReady = move.confirmedAt && !move.stoppedAt && dueAt(move).getTime() <= Date.now();
    if (!isReady) {
      if (isOver(move)) {
        await drop(context, move);
      }
      continue;
    }
    const { userId, fromEmail, toEmail } = move;
    const [user, taken] = await Promise.all([
      internalAdapter.findUserById(userId),
      internalAdapter.findUserByEmail(toEmail),
    ]);
    // The person moved the Account alone meanwhile, or the new mailbox joined another one.
    if (user?.email !== fromEmail || taken !== null) {
      logger.warn(`The move ${move.id} ended without a change.`);
      await drop(context, move);
      continue;
    }
    await internalAdapter.updateUser(userId, { email: toEmail, emailVerified: true });
    await internalAdapter.deleteUserSessions(userId);
    await internalAdapter.deleteAccounts(userId);
    await drop(context, move);
    finished.push({ id: userId, email: toEmail });
    await context.runInBackgroundOrAwait(send({ to: toEmail, ...writeMoveDone() }));
  }

  return finished;
}

/** The table of the moves, and what the links in the two letters do. */
export const moving = () =>
  ({
    id: "moving",
    schema: {
      move: {
        fields: {
          userId: {
            type: "string",
            required: true,
            unique: true,
            references: { model: "user", field: "id", onDelete: "cascade" },
          },
          fromEmail: { type: "string", required: true },
          toEmail: { type: "string", required: true },
          askedAt: { type: "date", required: true },
          confirmedAt: { type: "date", required: false },
          stoppedAt: { type: "date", required: false },
        },
      },
    },
    init: (context) => ({
      options: {
        databaseHooks: {
          user: {
            create: {
              // A new Account here would take the email away from the one that waits for it.
              before: async ({ email }) => {
                const moves = await context.adapter.findMany<Move>({
                  model: "move",
                  where: [{ field: "toEmail", value: email }],
                });
                if (moves.some((move) => !move.stoppedAt && !isOver(move))) {
                  throw new APIError("FORBIDDEN", { code: "EMAIL_WAITS" });
                }
              },
            },
          },
        },
      },
    }),
    endpoints: {
      /** A page calls it after a press. A mail scanner opens each link, and must decide nothing. */
      answerMove: createAuthEndpoint(
        "/move/answer",
        { method: "POST", body: z.object({ token: z.string() }) },
        async (ctx) => {
          const answer = Answer.safeParse(await verifyJWT(ctx.body.token, ctx.context.secret));
          const move = answer.success ? await find(ctx.context, "id", answer.data.move) : null;
          if (!answer.success || move === null || move.stoppedAt) {
            throw new APIError("GONE", { code: "MOVE_IS_OVER" });
          }
          const { does } = answer.data;
          await update(
            ctx.context,
            move,
            does === "stop" ? { stoppedAt: new Date() } : { confirmedAt: new Date() },
          );

          return ctx.json({ does, due_at: dueAt(move) });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
