import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  createApiKeysWorkflow,
  deleteApiKeysWorkflow,
  revokeApiKeysWorkflow,
} from "@medusajs/medusa/core-flows";
import { Policy } from "@mze-store/access";
import type { Decision } from "@mze-store/access";
import { Result } from "effect";
import type { AccessDetail } from "~/access/detail";
import { readPolicy, RULES, versionBefore } from "~/access/policy";
import { Shop } from "~/access/shop";
import type { AbilityId } from "~/access/shop";
import { ACCESS_MODULE } from "~/modules/access";

/** The proof that each function here asks for. Only the guard can make one. */
type Permission = Decision.Granted<"settings.access">;

/** Who changes the access, and what they have themselves. */
interface Giver {
  readonly id: string;
  readonly role: ReadonlyArray<AbilityId>;
}

const no = (message: string) => new MedusaError(MedusaError.Types.NOT_ALLOWED, message);

interface SavePolicy {
  /** The version that the Operator saw. Another one is true by now: then nothing is saved. */
  readonly version: number;
  /** Absent to put the version before back. */
  readonly groups?: Policy.Policy<string>;
  readonly by: Giver;
}

const savePolicyStep = createStep(
  "save-access-policy",
  async ({ version, groups, by }: SavePolicy, { container }) =>
    container.resolve(Modules.LOCKING).execute("access-policy", async () => {
      const current = await readPolicy(container);
      if (current.version !== version) {
        throw no(
          "Nothing was saved. Somebody else changed the access a moment ago. Load the page again.",
        );
      }
      const review = Policy.review(Shop, RULES, {
        before: current.groups,
        after: groups ?? (await versionBefore(container, current)),
        by: by.role,
      });
      if (Result.isFailure(review)) {
        throw no(review.failure);
      }

      const { policy, changes } = review.success;
      if (changes.length > 0) {
        await container.resolve(ACCESS_MODULE).createAccessPolicies({
          version: version + 1,
          groups: policy,
          operator_id: by.id,
        });
      }
      return new StepResponse({ version: version + 1, changes });
    }),
);

const savePolicyWorkflow = createWorkflow(
  "save-access-policy",
  (input: WorkflowData<SavePolicy>) => new WorkflowResponse(savePolicyStep(input)),
);

/** Makes the next version of the Access Policy. */
export async function savePolicy(
  container: MedusaContainer,
  _permission: Permission,
  input: SavePolicy,
): Promise<AccessDetail> {
  const { result } = await savePolicyWorkflow(container).run({ input });
  return {
    what: input.groups ? "policy" : "undone",
    version: result.version,
    changes: result.changes.map(({ group, gives, takes }) => ({
      group,
      gives: [...gives],
      takes: [...takes],
    })),
  };
}

/** What can leave the hand of this person: what they have, and what does not open every other door. */
function give(ids: ReadonlyArray<string>, by: Giver): ReadonlyArray<AbilityId> {
  const role = Shop.role(ids);
  const own = new Set(by.role);
  const tooMuch = role.map(Shop.get).find(({ id, canLend }) => !canLend || !own.has(id));
  if (tooMuch) {
    throw no(
      tooMuch.canLend
        ? `You cannot give “${tooMuch.title}”, because you do not have it yourself.`
        : `“${tooMuch.title}” belongs to a group only.`,
    );
  }
  if (role.length === 0) {
    throw no("Choose what it can do.");
  }
  return role;
}

interface Lend {
  readonly userId: string;
  readonly ability: string;
  readonly until: Date;
  readonly by: Giver;
}

const lendStep = createStep(
  "lend-ability",
  async ({ userId, ability, until, by }: Lend, { container }) => {
    const access = container.resolve(ACCESS_MODULE);
    give([ability], by);
    const [[person], old] = await Promise.all([
      access.listAccessOperators({ user_id: userId, is_active: true }),
      access.listAccessLoans({ user_id: userId, ability }),
    ]);
    if (!person) {
      throw no("Only a person from Pocket ID can have an Ability for a short time.");
    }
    await access.deleteAccessLoans(old.map(({ id }) => id));

    return new StepResponse(
      await access.createAccessLoans({ user_id: userId, ability, until, given_by: by.id }),
    );
  },
);

const lendWorkflow = createWorkflow("lend-ability", (input: WorkflowData<Lend>) => {
  lendStep(input);
});

/** Gives one person an Ability that ends by itself. A second Loan of the same Ability replaces the first. */
export async function lend(
  container: MedusaContainer,
  _permission: Permission,
  input: Lend,
): Promise<void> {
  await lendWorkflow(container).run({ input });
}

const endLoanStep = createStep("end-loan", async (id: string, { container }) => {
  const access = container.resolve(ACCESS_MODULE);
  const loan = await access.retrieveAccessLoan(id);
  await access.deleteAccessLoans([id]);

  return new StepResponse(loan);
});

const endLoanWorkflow = createWorkflow(
  "end-loan",
  (id: WorkflowData<string>) => new WorkflowResponse(endLoanStep(id)),
);

export async function endLoan(container: MedusaContainer, _permission: Permission, id: string) {
  const { result } = await endLoanWorkflow(container).run({ input: id });
  return result;
}

interface SaveProgram {
  readonly abilities: ReadonlyArray<string>;
  readonly until: Date;
  readonly by: Giver;
}

const saveProgramStep = createStep(
  "save-program",
  async ({ keyId, abilities, until, by }: SaveProgram & { keyId: string }, { container }) => {
    const access = container.resolve(ACCESS_MODULE);
    const role = give(abilities, by);
    const [known] = await access.listAccessPrograms({ api_key_id: keyId });
    const row = { api_key_id: keyId, abilities: [...role], until, given_by: by.id };
    await (known
      ? access.updateAccessPrograms({ id: known.id, ...row })
      : access.createAccessPrograms(row));

    return new StepResponse(role);
  },
);

const saveProgramWorkflow = createWorkflow(
  "save-program",
  (input: WorkflowData<SaveProgram & { keyId: string }>) =>
    new WorkflowResponse(saveProgramStep(input)),
);

/** Makes a key for a Program. The token is in the answer, and nobody can read it again. */
export async function makeProgram(
  container: MedusaContainer,
  _permission: Permission,
  { name, ...program }: SaveProgram & { readonly name: string },
) {
  // Before the key exists, so that a refusal leaves no key behind.
  give(program.abilities, program.by);
  const { result } = await createApiKeysWorkflow(container).run({
    input: { api_keys: [{ title: name, type: "secret", created_by: program.by.id }] },
  });
  const [key] = result;
  if (!key) {
    throw new Error("Medusa made no key.");
  }
  const { result: abilities } = await saveProgramWorkflow(container).run({
    input: { ...program, keyId: key.id },
  });

  return { id: key.id, token: key.token, abilities: [...abilities] };
}

/** Changes what a key can do. The key itself stays the same. */
export async function changeProgram(
  container: MedusaContainer,
  _permission: Permission,
  { id, ...program }: SaveProgram & { readonly id: string },
) {
  const key = await container.resolve(Modules.API_KEY).retrieveApiKey(id);
  const { result } = await saveProgramWorkflow(container).run({ input: { ...program, keyId: id } });

  return { name: key.title, abilities: [...result] };
}

const endProgramStep = createStep("end-program", async (keyId: string, { container }) => {
  const access = container.resolve(ACCESS_MODULE);
  const programs = await access.listAccessPrograms({ api_key_id: keyId });
  await access.deleteAccessPrograms(programs.map(({ id }) => id));

  return new StepResponse(undefined);
});

const endProgramWorkflow = createWorkflow("end-program", (keyId: WorkflowData<string>) => {
  endProgramStep(keyId);
});

/** Ends a key for good. First its Abilities, so that it can do nothing if the rest fails. */
export async function endProgram(
  container: MedusaContainer,
  _permission: Permission,
  { id, by }: { readonly id: string; readonly by: string },
) {
  const key = await container.resolve(Modules.API_KEY).retrieveApiKey(id);
  await endProgramWorkflow(container).run({ input: id });
  if (!key.revoked_at) {
    await revokeApiKeysWorkflow(container).run({
      input: { selector: { id }, revoke: { revoked_by: by } },
    });
  }
  await deleteApiKeysWorkflow(container).run({ input: { ids: [id] } });

  return { name: key.title };
}
