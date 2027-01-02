import { Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import type { WorkflowData } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  createCustomerAccountWorkflow,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import { z } from "@medusajs/framework/zod";
import { ACCOUNT_SERVICE } from "~/account/customer";
import type { Account } from "~/account/proof";

const Bound = z.object({ customer_id: z.string().nullish() });

/** The record in Medusa that stands for the Account. It knows the Customer, if there is one. */
const findIdentityStep = createStep(
  "find-account-identity",
  async ({ id }: Account, { container }) => {
    const auth = container.resolve(Modules.AUTH);
    const name = { entity_id: id, provider: ACCOUNT_SERVICE };
    const [known] = await auth.listAuthIdentities({ provider_identities: name });
    if (known) {
      const customerId = Bound.safeParse(known.app_metadata).data?.customer_id ?? null;

      return new StepResponse({ id: known.id, customerId }, null);
    }
    const made = await auth.createAuthIdentities({ provider_identities: [name] });

    return new StepResponse({ id: made.id, customerId: null }, made.id);
  },
  async (made, { container }) => {
    if (made) {
      await container.resolve(Modules.AUTH).deleteAuthIdentities([made]);
    }
  },
);

interface Mailbox {
  readonly customerId: string | null;
  readonly email: string;
}

interface Claim extends Mailbox {
  readonly customerId: string;
}

/**
 * Gives the Customer the email that the Account has now.
 *
 * The Account service lets one Account have an email. So another Customer with the same one is late:
 * their Account moved to a new email, and they did not come back since. They get theirs when they do.
 */
const followEmailStep = createStep(
  "follow-account-email",
  async ({ customerId, email }: Mailbox, { container }) => {
    const customers = container.resolve(Modules.CUSTOMER);
    const [holders, own] = await Promise.all([
      customers.listCustomers({ email, has_account: true }),
      customerId === null ? [] : customers.listCustomers({ id: customerId }),
    ]);
    const late = holders.filter(({ id }) => id !== customerId);
    const behind = own.filter((customer) => customer.email !== email);
    for (const { id } of late) {
      await customers.updateCustomers(id, { email: null });
    }
    for (const { id } of behind) {
      await customers.updateCustomers(id, { email });
    }

    return new StepResponse(
      undefined,
      [...behind, ...late].map((before) => ({ id: before.id, email: before.email })),
    );
  },
  async (before, { container }) => {
    const customers = container.resolve(Modules.CUSTOMER);
    for (const { id, email } of before ?? []) {
      await customers.updateCustomers(id, { email });
    }
  },
);

/** The Customer of an Account, if it ever came to the shop. */
const findCustomerStep = createStep(
  "find-account-customer",
  async ({ id }: Account, { container }) => {
    const [known] = await container
      .resolve(Modules.AUTH)
      .listAuthIdentities({ provider_identities: { entity_id: id, provider: ACCOUNT_SERVICE } });

    return new StepResponse(Bound.safeParse(known?.app_metadata).data?.customer_id ?? null);
  },
);

/** A Guest Order belongs to whoever proves its mailbox. An Order of another Account stays there. */
const claimOrdersStep = createStep(
  "claim-guest-orders",
  async ({ customerId, email }: Claim, { container }) => {
    const { data } = await container.resolve("query").graph({
      entity: "order",
      fields: ["id", "customer_id", "customer.has_account"],
      filters: { email },
    });
    const guests = data.flatMap(({ id, customer_id: guest, customer }) =>
      guest === customerId || customer?.has_account
        ? []
        : [{ id, customer_id: guest ?? undefined }],
    );
    await container
      .resolve(Modules.ORDER)
      .updateOrders(guests.map(({ id }) => ({ id, customer_id: customerId })));

    return new StepResponse(guests.length, guests);
  },
  async (guests, { container }) => {
    await container.resolve(Modules.ORDER).updateOrders(guests ?? []);
  },
);

const lockOf = ({ id }: Account) => `account:${id}`;

/** Gives the Customer the new email of an Account at once, and not only at the next Token Exchange. */
export const followAccountWorkflow = createWorkflow(
  "follow-account",
  (account: WorkflowData<Account>) => {
    const lock = transform(account, lockOf);
    acquireLockStep({ key: lock, timeout: 5, ttl: 30 });
    followEmailStep({ customerId: findCustomerStep(account), email: account.email });
    releaseLockStep({ key: lock });
  },
);

/**
 * Makes an Account able to act as its Customer: Provisioning, and the Claim in the same act.
 *
 * It runs at each Token Exchange, and not only at the first. A person with an Account can still buy
 * as a guest, and then finds that Order here the next time.
 */
export const enterShopWorkflow = createWorkflow("enter-shop", (account: WorkflowData<Account>) => {
  const lock = transform(account, lockOf);
  acquireLockStep({ key: lock, timeout: 5, ttl: 30 });
  const identity = findIdentityStep(account);
  followEmailStep({ customerId: identity.customerId, email: account.email });
  const made = when("account-is-new", identity, ({ customerId }) => customerId === null).then(() =>
    createCustomerAccountWorkflow.runAsStep({
      input: { authIdentityId: identity.id, customerData: { email: account.email } },
    }),
  );
  const customerId = transform(
    { identity, made },
    ({ identity: { customerId: known }, made: customer }) => known ?? customer?.id ?? "",
  );
  const claimed = claimOrdersStep({ customerId, email: account.email });
  releaseLockStep({ key: lock });

  return new WorkflowResponse({ identityId: identity.id, customerId, claimed });
});
