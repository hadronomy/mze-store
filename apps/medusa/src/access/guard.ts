import type {
  AuthContext,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type { Ability } from "@mze-store/access";
import { Decision } from "@mze-store/access";
import { note } from "./activity";
import { readPolicy } from "./policy";
import { privateDataIn } from "./private-data";
import { abilitiesFor, Shop } from "./shop";
import type { AbilityId } from "./shop";
import { readWho } from "./who";
import type { Who } from "./who";

/** When this browser last proved who is in front of it, in epoch milliseconds. */
const ProofSession = z.looseObject({ proved_at: z.number() });

const provedAtIn = ({ session }: MedusaRequest) =>
  ProofSession.safeParse(session).data?.proved_at ?? 0;

/** Medusa serves these without a sign-in. */
const WITHOUT_SIGN_IN = new Set(["/admin/feature-flags"]);

/** Somebody whom the guard let pass, with everything that they can do at this moment. */
export interface Pass {
  readonly who: Who;
  readonly role: ReadonlyArray<AbilityId>;
}

const passes = new WeakMap<MedusaRequest, Pass>();

/** Who sent this request. Every admin route can ask: the guard ran before it. */
export const passOf = (req: MedusaRequest): Pass => {
  const pass = passes.get(req);
  if (!pass) {
    throw new Error("The guard did not see this request.");
  }
  return pass;
};

/** What the admin panel reads to say what is missing, and to ask for the passkey. */
export interface Refusal {
  readonly type: "access_refused" | "proof_needed";
  readonly message: string;
  readonly ability?: AbilityId;
}

const refuse = (res: MedusaResponse<Refusal>, refusal: Refusal) => {
  res.status(403).json(refusal);
};

const names = new Intl.ListFormat("en", { type: "disjunction" });

const refusalOf = ({ missing, holders }: Decision.Refused<AbilityId>): Refusal => ({
  type: "access_refused",
  message: `You do not have “${Shop.get(missing).title}”. Ask somebody in ${names.format(holders)}.`,
  ability: missing,
});

/** The fields that a request changes. The form of a Product always sends its status, also when it is the same. */
async function changedFields(
  { body, method, scope }: MedusaRequest,
  path: string,
): Promise<ReadonlyArray<string>> {
  const sent = new Map(Object.entries(body ?? {}));
  const [, productId] = /^\/admin\/products\/(prod_\w+)\/?$/u.exec(path) ?? [];
  if (method === "POST" && productId !== undefined && sent.has("status")) {
    const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      fields: ["status"],
      filters: { id: productId },
    });
    if (data[0]?.status === sent.get("status")) {
      sent.delete("status");
    }
  }
  return [...sent.keys()];
}

/**
 * Stands before every address of the admin API. It lets a request pass only when
 * each Ability that it needs is there, and it keeps what the request did.
 */
export async function guard(
  req: MedusaRequest & { readonly auth_context?: AuthContext },
  res: MedusaResponse,
  next: MedusaNextFunction,
): Promise<void> {
  const { method, scope } = req;
  // Express cuts “/admin” from `req.path` here.
  const path = req.originalUrl.split("?")[0] ?? "";
  if (WITHOUT_SIGN_IN.has(path)) {
    next();
    return;
  }

  const who = req.auth_context && (await readWho(scope, req.auth_context, provedAtIn(req)));
  if (!who) {
    refuse(res, {
      type: "access_refused",
      message: "Your access to the shop ended. Ask an administrator.",
    });
    return;
  }

  const policy = await readPolicy(scope);
  const now = Date.now();
  const isReading = method === "GET" || method === "HEAD";
  const role = who.isOwner ? Shop.ids : Decision.roleOf(Shop, policy.groups, who.holder, now);
  const needed = abilitiesFor(method, path, await changedFields(req, path));
  if (needed === undefined && !who.isOwner) {
    refuse(res, {
      type: "access_refused",
      message:
        who.kind === "program"
          ? "This key cannot use this address. Change its Abilities on the Access page."
          : "Only an administrator can do this.",
    });
    return;
  }

  const hidden = [...privateDataIn(req)].find(
    (kind) => !Shop.showing(kind).some(({ id }) => role.includes(id)),
  );
  if (hidden) {
    refuse(res, {
      type: "access_refused",
      message: `This request asks for private data that you cannot see: ${hidden}.`,
    });
    return;
  }

  const asked = needed ?? [];
  for (const ability of asked) {
    const decision = Decision.decide(
      Shop,
      policy.groups,
      who.holder,
      // To look needs no new proof. To change does.
      isReading ? withoutProof(ability) : ability,
      now,
    );
    if (decision._tag === "Refused") {
      refuse(res, refusalOf(decision));
      return;
    }
    if (decision._tag === "Stale") {
      refuse(res, {
        type: "proof_needed",
        message: `Use your passkey again to ${ability.title.toLowerCase()}.`,
        ability: ability.id,
      });
      return;
    }
  }

  passes.set(req, { who, role });
  res.on("finish", () => {
    if (res.statusCode < 400) {
      void note(scope, { who, abilities: asked.map(({ id }) => id), method, path });
    }
  });
  next();
}

const withoutProof = ({ id }: Ability.Ability<AbilityId>) => ({ id, proof: undefined });
