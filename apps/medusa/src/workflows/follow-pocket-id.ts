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
  createUsersWorkflow,
  deleteUsersWorkflow,
  updateUsersWorkflow,
} from "@medusajs/medusa/core-flows";
import { noteFromPocketId } from "~/access/activity";
import type { AccessDetail } from "~/access/detail";
import { emailOf, nameOf, Person } from "~/access/scim";
import type { Group } from "~/access/scim";
import { ACCESS_MODULE } from "~/modules/access";
import type { StoredGroup, StoredOperator } from "~/modules/access/service";
import { POCKET_ID } from "~/pocket-id";

// No step here undoes its work. Pocket ID compares what we have with what it has,
// after each change and each hour, and sends again what is different. So a request
// that stops in the middle is complete after the next one.

/** One change at a time: two requests for the same new person must not make two Users. */
const inTurn = <A>(container: MedusaContainer, job: () => Promise<A>): Promise<A> =>
  container.resolve(Modules.LOCKING).execute(POCKET_ID, job, { timeout: 10 });

const gone = (what: string, id: string) =>
  new MedusaError(MedusaError.Types.NOT_FOUND, `There is no ${what} ${id}.`);

interface Kept<A> {
  /** Absent for a new one. */
  readonly id?: string;
  readonly resource: A;
}

/** Finds the person, also one who left. A person who returns is the same User, with the same history. */
async function findOperator(
  container: MedusaContainer,
  { id, resource }: Kept<Person>,
): Promise<StoredOperator | undefined> {
  const [known] = await container
    .resolve(ACCESS_MODULE)
    .listAccessOperators(id === undefined ? { pocket_id: resource.externalId } : { id }, {
      withDeleted: id === undefined,
      order: { created_at: "DESC" },
      take: 1,
    });
  if (id !== undefined && !known) {
    throw gone("person", id);
  }
  return known;
}

/** The User of a person: the one they had, or the one with their email, or a new one. */
async function userFor(
  container: MedusaContainer,
  person: Person,
  known: StoredOperator | undefined,
): Promise<string> {
  const users = container.resolve(Modules.USER);
  if (known) {
    await users.restoreUsers([known.user_id]);
    return known.user_id;
  }

  const email = emailOf(person);
  const [same] = await users.listUsers({ email }, { take: 1 });
  if (!same) {
    const { result } = await createUsersWorkflow(container).run({ input: { users: [{ email }] } });
    const [made] = result;
    if (!made) {
      throw new Error(`Medusa made no User for ${person.externalId}.`);
    }
    return made.id;
  }

  const [other] = await container
    .resolve(ACCESS_MODULE)
    .listAccessOperators({ user_id: same.id }, { take: 1 });
  if (other) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Another person from Pocket ID has this email already.",
    );
  }
  return same.id;
}

/** A person can sign in exactly as long as they have this identity. */
async function keepIdentity(
  container: MedusaContainer,
  { pocketId, userId, isActive }: { pocketId: string; userId: string; isActive: boolean },
): Promise<void> {
  const auth = container.resolve(Modules.AUTH);
  const [identity] = await auth.listAuthIdentities({
    provider_identities: { provider: POCKET_ID, entity_id: pocketId },
  });
  if (isActive && !identity) {
    await auth.createAuthIdentities({
      provider_identities: [{ provider: POCKET_ID, entity_id: pocketId }],
      app_metadata: { user_id: userId },
    });
  }
  if (!isActive && identity) {
    await auth.deleteAuthIdentities([identity.id]);
  }
}

/** What to write in the Activity, or nothing when only a small field changed. */
function changeOf(known: StoredOperator | undefined, person: Person): AccessDetail | undefined {
  const name = nameOf(person);
  if (!known) {
    return { what: "joined", person: name };
  }
  const wasActive = known.is_active && !known.deleted_at;
  if (wasActive !== person.active) {
    return { what: person.active ? "returned" : "paused", person: name };
  }
  const before = Person.safeParse(known.profile).data;
  return before && nameOf(before) !== name
    ? { what: "renamed", person: name, before: nameOf(before) }
    : undefined;
}

const keepPersonStep = createStep("keep-person", async (input: Kept<Person>, { container }) =>
  inTurn(container, async () => {
    const access = container.resolve(ACCESS_MODULE);
    const { resource: person } = input;
    const known = await findOperator(container, input);
    const userId = await userFor(container, person, known);
    // Medusa saves the email too, and its type does not say so.
    const user = {
      id: userId,
      email: emailOf(person),
      first_name: person.name?.givenName ?? person.displayName ?? person.userName,
      last_name: person.name?.familyName ?? "",
    };
    await updateUsersWorkflow(container).run({ input: { updates: [user] } });

    const row = {
      user_id: userId,
      pocket_id: person.externalId,
      profile: person,
      is_active: person.active,
    };
    if (known?.deleted_at) {
      await access.restoreAccessOperators([known.id]);
    }
    const operator = known
      ? await access.updateAccessOperators({ id: known.id, ...row })
      : await access.createAccessOperators(row);
    // The record closes first, and the sign-in after it. To open goes the same way.
    await keepIdentity(container, {
      pocketId: person.externalId,
      userId,
      isActive: person.active,
    });
    await noteFromPocketId(container, changeOf(known, person));

    return new StepResponse(operator);
  }),
);

const removePersonStep = createStep("remove-person", async (id: string, { container }) =>
  inTurn(container, async () => {
    const access = container.resolve(ACCESS_MODULE);
    const [[person], groups] = await Promise.all([
      access.listAccessOperators({ id }),
      access.listAccessGroups(),
    ]);
    if (!person) {
      throw gone("person", id);
    }
    const loans = await access.listAccessLoans({ user_id: person.user_id }, { select: ["id"] });

    await access.softDeleteAccessOperators([id]);
    await keepIdentity(container, {
      pocketId: person.pocket_id,
      userId: person.user_id,
      isActive: false,
    });
    // A person who returns starts with what Pocket ID gives them then, and with nothing from before.
    await access.updateAccessGroups(
      groups.flatMap(({ id: groupId, members }) =>
        members.includes(id)
          ? [{ id: groupId, members: members.filter((member) => member !== id) }]
          : [],
      ),
    );
    await access.deleteAccessLoans(loans.map((loan) => loan.id));
    await deleteUsersWorkflow(container).run({ input: { ids: [person.user_id] } });
    await noteFromPocketId(container, {
      what: "left",
      person: nameOf(Person.parse(person.profile)),
    });

    return new StepResponse(undefined);
  }),
);

const keepGroupStep = createStep(
  "keep-group",
  async ({ id, resource: { externalId, displayName, members } }: Kept<Group>, { container }) =>
    inTurn(container, async () => {
      const access = container.resolve(ACCESS_MODULE);
      const [[known], people] = await Promise.all([
        access.listAccessGroups(id === undefined ? { pocket_id: externalId } : { id }),
        access.listAccessOperators({}, { select: ["id", "profile"] }),
      ]);
      if (id !== undefined && !known) {
        throw gone("group", id);
      }

      const row = { name: displayName, pocket_id: externalId, members: [...members] };
      const group = known
        ? await access.updateAccessGroups({ id: known.id, ...row })
        : await access.createAccessGroups(row);

      const before = known?.members ?? [];
      const namesOf = (isOne: (id: string) => boolean) =>
        people.flatMap((person) =>
          isOne(person.id) ? [nameOf(Person.parse(person.profile))] : [],
        );
      const added = namesOf((one) => members.includes(one) && !before.includes(one));
      const removed = namesOf((one) => before.includes(one) && !members.includes(one));
      if (!known || added.length > 0 || removed.length > 0) {
        await noteFromPocketId(container, { what: "group", group: displayName, added, removed });
      }

      return new StepResponse(group);
    }),
);

const removeGroupStep = createStep("remove-group", async (id: string, { container }) =>
  inTurn(container, async () => {
    const access = container.resolve(ACCESS_MODULE);
    const [group] = await access.listAccessGroups({ id });
    if (!group) {
      throw gone("group", id);
    }
    await access.deleteAccessGroups([id]);
    await noteFromPocketId(container, { what: "group-ended", group: group.name });

    return new StepResponse(undefined);
  }),
);

/** Makes the Operator of one person, or brings them up to date. */
export const keepPersonWorkflow = createWorkflow(
  "keep-person",
  (input: WorkflowData<Kept<Person>>): WorkflowResponse<StoredOperator> =>
    new WorkflowResponse(keepPersonStep(input)),
);

/** Ends the access of one person at once, also in a browser that is open. */
export const removePersonWorkflow = createWorkflow("remove-person", (id: WorkflowData<string>) => {
  removePersonStep(id);
});

/** Keeps an Operator Group and the people in it. */
export const keepGroupWorkflow = createWorkflow(
  "keep-group",
  (input: WorkflowData<Kept<Group>>): WorkflowResponse<StoredGroup> =>
    new WorkflowResponse(keepGroupStep(input)),
);

export const removeGroupWorkflow = createWorkflow("remove-group", (id: WorkflowData<string>) => {
  removeGroupStep(id);
});
