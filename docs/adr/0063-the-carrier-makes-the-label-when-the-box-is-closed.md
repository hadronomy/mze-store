# The Carrier makes the label when the box is closed

An Operator made each label on the page of the Carrier, and typed the address there by hand. Then they
scanned the number back into Medusa. Correos Express and Correos can make the label from an API, and they
answer with the number and a PDF.

No document of a company tells the shop everything. Correos Express cannot cancel a label. Correos can,
until it has the box. A line can break after the company made the label, and then nobody knows.

## Decision

**One press packs the Parcel.** An Operator writes the weight and presses Enter. Medusa asks the Carrier,
packs the Parcel with the number, and opens the print window. When there is no label, nothing is packed.

**A “no” is an answer and not an error.** The Carrier can refuse the account, decline the Parcel, or not
answer. Each one comes back as data, in the words of the company, with the part that it means. The page
says where to correct it.

**The declaration of a Carrier says what it can do with a label**, and the compiler asks its code for
exactly that. A Carrier that `cancels` must have `cancel`. One without an API says `Labels.byHand`, and its
field for the sticker stays.

**Medusa keeps no PDF.** The first fulfillment of a Parcel remembers the numbers that the Carrier gave and
the weight of each box. That is enough to print again or to cancel. It counts only while the Parcel has
that number, so a new sticker needs no cleaning. An Erasure removes it with the address.

**The paper belongs to the computer.** Each browser remembers what is in its printer, and the next free
sticker on a sheet. Each Carrier takes the nearest paper that it has. The PDF asks the print window for its
real size, because a scanner cannot read a small barcode.

**A new label comes before the old one goes.** When the Carrier keeps the old one, the page says so and the
work goes on. Nobody stays with a box on the table because a company does not answer.

## Considered options

- **Print first, and pack with a scan of that label.** It catches a label on the wrong box. It also needs
  a scanner and one more step for each box.
- **Many labels at once.** Fast on a busy day, but a person must then find the box of each label.
- **A Medusa fulfillment provider for each Carrier.** It makes a label inside the fulfillment of one Order.
  A Parcel can have several, and a “no” comes back only as a text.
- **A program on the computer that prints without a window.** It saves one Enter. It can come later,
  because only the last step changes.
- **Send the label again by itself after a broken line.** Neither company documents a key that stops a
  second label.

## Consequences

- After no answer, a second press can make a second label. The page says that only the last one is good.
- The lock on an Order lasts 90 seconds, because a company can take half a minute.
- A Parcel between the Canary Islands and the rest of Spain needs customs papers. Medusa refuses to make
  that label, and the sticker of a person still works.
- The shop needs a telephone in its location.
- The weight of a Product is only a proposal. Without it, the field is empty.
- No company has seen this code yet. It follows their documents, and the pretend companies answer as the
  documents say. The first real label can prove the rest.
