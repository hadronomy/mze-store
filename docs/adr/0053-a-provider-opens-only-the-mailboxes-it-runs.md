# A provider opens only the mailboxes that it runs

A Shopper can sign in with Google. When their email already has an Account, both become one without
a question, but only if Google runs that mailbox: an address at `gmail.com`, or one of an
organisation that Google names in the claim `hd`. All others prove the mailbox with one Sign-in
Code. After that, Google opens the same Account each time.

## Why not trust a verified email

Google checks an address such as `nuria@example.com` once, on the day that the person adds it. It
can have another owner years later. Google itself says so, and names the same two cases as safe.
If the shop trusted each verified email, the old owner could open the Account of the new one, with
their past Orders and addresses.

The same rule stops a provider with weak checks. Such a provider can say anything about a mailbox,
and the shop still asks for a code.

## One list

[`providers.ts`](../../packages/auth/src/providers.ts) is the list of providers. Each entry says who
it is, where its OpenID Connect service is, and which mailboxes it runs. The server, the buttons and
the names of the settings all come from it. Any service that speaks OpenID Connect fits:

```ts
Provider.oidc({
  id: "gitlab",
  title: "GitLab",
  secrets: "GITLAB",
  issuer: "https://gitlab.com",
});
```

An entry without `vouches` asks each new person for a code. The two settings must be in the schemas,
or the package does not compile. Without values, the page shows no button.

## Considered options

- **Always ask for a code.** It is as safe, and most people have a Gmail address. They would prove a
  mailbox to the shop that Google just proved.
- **Never join.** A person then has two Accounts for one mailbox, and their Orders in one of them.
- **The built-in Google provider of Better Auth.** Each provider has its own code there. One way for
  all of them means that the joining rule can read the same claims everywhere.

## Consequences

- The shop keeps no token of a provider. It asks who a person is, and never reads their data there.
- A person who changes their email at Google keeps their Account, because it hangs on the ID that
  Google gives them. The email of the Account changes only in the shop.
- Google Cloud needs `<BETTER_AUTH_URL>/api/auth/callback/google` as a redirect address.
