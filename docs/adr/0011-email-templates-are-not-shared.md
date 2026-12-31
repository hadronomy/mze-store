# Email templates stay with their owner; only design tokens are shared

Two systems send email. better-auth sends verification and password reset from the storefront; Medusa sends order confirmations from the backend. One Resend account, two separate integrations, templates living with whichever system owns the trigger and the data.

The tempting alternative — one shared React Email package consumed by both — crosses a module-format boundary. The backend can only consume **CJS** (ADR-0012), while the storefront is ESM. A shared TSX package would have to be dual-emitted from `vp pack` and stay correct in both formats, and cross-format shared packages are exactly the class of thing that produced the hardest-to-diagnose failure we hit during evaluation.

Only **pure-TypeScript design tokens** are shared — colours, type scale, spacing. Those are format-agnostic and are what actually makes the emails look like one brand. The markup is not shared.

## Consequences

Some structural duplication between the two template sets. Accepted: four templates is not enough duplication to justify the risk.

We also rejected routing better-auth's email through Medusa's notification module. It would make sign-up depend on the commerce backend being reachable, which is a bad coupling for the one email that must always send.

A template is a React component, and `renderToStaticMarkup` turns it into HTML. It uses tables and inline styles, because Outlook knows nothing newer. We write the plain version by hand from the same words, because a converted table is hard to read. This needs no email framework.

The drawings of the brand travel inside the email. Many mail clients hide a linked picture until the reader agrees, and Gmail shows no SVG. The backend keeps each drawing as an SVG and turns it into a PNG when it writes the email. So a drawing can change with the Order, and the repository holds no copy as pixels.

Everything that a Shopper must know is text. An email with hidden pictures loses its flower, and still says where the Order is.

Development sends to a local inbox, so nothing leaves by accident. See
[ADR-0038](./0038-development-keeps-payments-and-emails-on-the-computer.md).
