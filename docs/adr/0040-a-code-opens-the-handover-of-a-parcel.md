# A code opens the handover of a parcel

A Shopper who collects an Order shows the QR code of their email. An Operator scans it
with the camera of a phone. The phone opens a page of the admin with the Order number,
the name of the Shopper, a picture of each item, and one button.

The code holds `MEDUSA_URL/r/` and the ID of the parcel, which has 80 random bits. The
address behind it redirects to the page in the admin, and the admin asks for a sign-in.
So a photo of the code shows nothing to a stranger, and the Order number alone opens
nothing.

## Why QR

The camera of every phone opens a QR code without an app. Aztec and Data Matrix are
smaller, but we found no proof that every phone camera opens them.

The code has the look of the mandala: leaves in the corners, dots that join, and the
flower in the middle. The flower hides some dots, and the error correction of the code
repairs them. A test reads codes of three sizes from their pixels.

## What we did not choose

- **The Order number in the code.** Six digits are easy to guess, and a camera shows
  them as text and opens nothing.
- **The full address of the page.** It makes a denser code, which a camera reads from a
  shorter distance. It would also break old emails when the page moves.
- **The Order page of Medusa.** It works on a phone, but the button is far below many
  things that nobody needs at the counter.
- **A handover without a sign-in.** Anybody with the email could then mark an Order as
  collected.

## Consequences

- A Shopper who scans their own code sees the sign-in page of the admin, and its
  address.
- The phone at the counter must reach `MEDUSA_URL`.
- Medusa has no way back after a handover. The page therefore shows who and what
  before the button.
