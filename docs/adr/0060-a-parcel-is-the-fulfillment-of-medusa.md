# A Parcel is the fulfillment of Medusa

An Operator packs an Order, writes the number of the sticker, and the Carrier takes the box. Medusa
already has most of this: a fulfillment with its items, its address, its labels, and the moments when
it left and arrived. It does not know which Carrier brings it.

## Decision

The shop has no second table of Parcels. `~/parcels` reads and changes the fulfillments of Medusa, with
the workflows of Medusa. The label holds the number and the link of its page. The Carrier is not
stored: `@mze-store/carriers` reads it from the link.

A Parcel is packed when its fulfillment exists, taken when it has a shipment, and delivered when Medusa
says so. The Shopper hears of it when it is taken, and not when it is packed.

## Considered options

- **A module of our own, with a row for each Parcel.** It has to follow each change that an Operator
  makes in the forms of Medusa. Two lists of the same boxes do not stay equal.
- **The Carrier in the metadata of the fulfillment.** A Parcel from the form of Medusa has a link and
  no such metadata. The link says it for both.

## Consequences

- The forms of Medusa keep working, and their Parcels are on the same page. One with a number and no
  link shows the number alone.
- An Erasure needs nothing new. It removes the label, and the Carrier goes with it.
- When a Carrier changes the address of its page, the old links stay as they are. They would not open
  any more either way.
- The steps that a Carrier reports have no place in a fulfillment. They need a table of their own when
  the shop follows its Parcels.
