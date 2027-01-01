# Provisioning and Claim are one act, behind one route

Binding an Account to a Customer and giving it the Guest Orders of its mailbox are a single operation, not two features — and the whole thing sits behind one custom route, `POST /store/auth/session`.

## Why one act

`createCustomerAccountWorkflow` in core always creates:

```js
createCustomersWorkflow.runAsStep({ … })              // has_account: !!authIdentityId
setAuthAppMetadataStep({ authIdentityId, actorType: "customer", value: customer.id })
```

That last step is what makes `actor_id` appear in later tokens. Nothing in core looks for Guest Orders, so the Claim needs custom work regardless.

As a separate post-purchase feature, the Claim could run before the Account has a Customer. Inside Provisioning it always has one.

## Why one route

Medusa's stock flow is two calls — `/auth/customer/better-auth`, then `/store/customers` — because it has a two-phase identity model: after authenticating you hold an `auth_identity_id` but no `actor_id`, and are authenticated-but-unable-to-act.

That is Medusa's internal concern. Exposing it means the storefront must understand the two-phase model, handle a token that verifies but cannot act, and orchestrate a second call. One route that verifies, provisions, and returns a token already carrying `actor_id` keeps that inside the backend where it belongs.

This is a deliberate deviation from Medusa convention. A reader expecting the stock flow should find this note rather than assume an oversight.

The route is also the only door. `authMethodsPerActor.customer` is empty, so the stock flow refuses each Shopper. There is no auth module provider, because one would open that flow again.

## When a Claim fires

At each Token Exchange. The workflow looks for the Guest Orders of the email that the Account has now, and moves them to its Customer.

An Account has a proven email from its first second (ADR-0052), so the first exchange can already claim. The later ones matter as much. Medusa gives each guest checkout a guest Customer, also when that person has an Account, so a new Guest Order can appear at any time. A Shopper who changes their email gets the Guest Orders of the new one in the same way.

The workflow moves Orders, and does not adopt the guest Customer. Adoption works only once, and this must work each time. One way is enough for both.

## Consequences

- A Claim needs no prompt and no subscriber.
- The workflow is idempotent, and runs under a lock for each Account. Two pages that open together make one Customer.
- The guest Customer stays, without Orders. A Cart that is open now can still point to it.
- Compensation matters: a Customer created without its `app_metadata` binding is an orphan that will never be reachable. The create-and-bind pair must roll back together.
