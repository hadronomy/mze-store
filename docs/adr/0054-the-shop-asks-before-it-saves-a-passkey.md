# The shop asks before it saves a passkey

After a person enters with a Sign-in Code, the page asks once: save a passkey, or not now. The next
time the browser offers that passkey under the email field, and the person enters with a finger, a
face or the PIN of the device. There is no extra button, and a person without a passkey sees no
difference.

## Why it asks

WebAuthn can also make a passkey without a question (`mediation: "conditional"`). Browsers allow
that only just after a sign-in with a saved password. An Account has no password
([ADR-0052](./0052-an-account-has-no-password.md)), so that way never opens here.

## The rules

- **A passkey needs the finger, the face or the PIN.** It is the only proof at that moment, so an
  open computer on a desk must not be enough.
- **The sign-in must be less than one hour old.** A stolen session of yesterday cannot add a way in
  that stays after the person signs out.
- **The name comes from where the passkey lives**, such as “iCloud Keychain”. The list of passkeys
  can then tell two of them apart.

## Consequences

- A passkey belongs to the host name in `BETTER_AUTH_URL`, for always. If the shop moves to another
  host name, all passkeys stop, and each person enters with a code and saves a new one. Decide the
  name of the shop on the internet before launch.
- A passkey never replaces the mailbox. A person without their device uses a code.
