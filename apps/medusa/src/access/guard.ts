import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import type { Ability } from "@mze-store/access";
import { Decision } from "@mze-store/access";
import { note } from "./activity";
import { readPolicy } from "./policy";
import type { CurrentPolicy } from "./policy";
import { privateDataIn } from "./private-data";
import { lookIn, provedAtIn } from "./session";
import { abilitiesFor, Shop } from "./shop";
import { OWNERS } from "./start";
import type { AbilityId } from "./shop";
import { readWho } from "./who";
import type { SignedIn, Who } from "./who";

/** Medusa serves these without a sign-in. */
const WITHOUT_SIGN_IN = new Set(["/admin/feature-flags"]);

/** Somebody whom the guard let pass, with everything that they can do at this moment. */
export interface Pass {
  readonly who: Who;
  readonly role: ReadonlyArray<AbilityId>;
  readonly policy: CurrentPolicy;
  /** The Operator Group through whose eyes they look at the admin. */
  readonly look?: string;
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

/** The proof that this request may do something, for the functions that ask for one. */
export const grantOf = <Id extends AbilityId>(
  req: MedusaRequest,
  ability: Ability.Ability<Id>,
): Decision.Granted<Id> => {
  const { who, policy } = passOf(req);
  const decision = Decision.decide(Shop, policy.groups, who.holder, ability, Date.now());
  if (decision._tag !== "Granted") {
    throw new MedusaError(MedusaError.Types.FORBIDDEN, `You do not have “${ability.title}”.`);
  }
  return decision;
};

/** What the admin panel reads to say what is missing, and to ask for the passkey. */
export interface Refusal {
  readonly type: "access_refused" | "proof_needed" | "only_looking";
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
  req: MedusaRequest & { readonly auth_context?: SignedIn },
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

  const sender = req.auth_context;
  const real = sender && (await readWho(scope, sender, provedAtIn(req, sender.actor_id)));
  if (!real) {
    refuse(res, {
      type: "access_refused",
      message: "Your access to the shop ended. Ask an administrator.",
    });
    return;
  }

  const policy = await readPolicy(scope);
  const now = Date.now();
  const isReading = method === "GET" || method === "HEAD";
  const look = lookIn(req, real.id);
  const isLooking = look !== undefined && path !== LOOK;
  const mine = roleOf(real, policy);
  const who = isLooking ? throughTheEyesOf(look, real, policy.groups[look] ?? [], mine) : real;
  if (isLooking && !isReading) {
    refuse(res, {
      type: "only_looking",
      message: `You look at the admin as ${look}. Leave that first, and then change something.`,
    });
    return;
  }
  const role = isLooking ? roleOf(who, policy) : mine;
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

  passes.set(req, { who, role, policy, ...(isLooking && { look }) });
  res.on("finish", () => {
    // To look as a group changes nothing, so it is no news.
    if (res.statusCode < 400 && !isLooking && path !== LOOK) {
      void note(req, { who, abilities: asked.map(({ id }) => id), method, path });
    }
  });
  next();
}

/** The one thing that somebody who looks as a group can do: look as another one, or stop. */
const LOOK = "/admin/access/look";

const roleOf = ({ isOwner, holder }: Who, { groups }: CurrentPolicy) =>
  isOwner ? Shop.ids : Decision.roleOf(Shop, groups, holder, Date.now());

/** The same person with the Abilities of one group. Never with more than their own: to look must not open a door. */
const throughTheEyesOf = (
  group: string,
  who: Who,
  theirs: ReadonlyArray<AbilityId>,
  mine: ReadonlyArray<AbilityId>,
): Who => ({
  ...who,
  isOwner: who.isOwner && group === OWNERS,
  holder: {
    groups: [],
    own: theirs.filter((ability) => mine.includes(ability)),
    loans: [],
    provedAt: 0,
  },
});

const withoutProof = ({ id }: Ability.Ability<AbilityId>) => ({ id, proof: undefined });
