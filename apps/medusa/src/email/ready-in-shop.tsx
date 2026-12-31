import { drawings } from "./drawings";
import {
  HELP,
  inWords,
  Items,
  Notes,
  OrderNumber,
  plainItems,
  plainNote,
  Progress,
  writeLetter,
} from "./letter";
import type { Note, Steps } from "./letter";
import type { Parcel } from "./parcel";

/** Tells a Shopper that a parcel waits for them in the shop. */
export function writeReadyInShop({ order, preparedAt, shop = [], lines, isWholeOrder }: Parcel) {
  const title = "Ya puedes recogerlo.";
  const lead = `${isWholeOrder ? "Tu pedido te espera" : "Una parte de tu pedido te espera"} en la tienda. Dinos este número.`;
  const steps: Steps = [
    { name: "Preparando", day: order.placedAt },
    { name: "Listo", day: preparedAt },
    { name: "Recogido", day: undefined },
  ];
  const items = lines.map(inWords);
  const where: Note = { title: "Recógelo en", lines: shop };

  return writeLetter(
    {
      subject: `Tu pedido ${order.number} te espera en la tienda`,
      flower: drawings.bloom,
      title,
      lead,
      children: (
        <>
          <div style={{ height: 18 }} />
          <OrderNumber number={order.number} />
          <Progress steps={steps} />
          {/* The Shopper reads this on the way, so the place comes before the items. */}
          <Notes notes={[where, HELP]} />
          <div style={{ height: 12 }} />
          <Items items={items} />
        </>
      ),
    },
    [
      `${title}\n${lead}`,
      `Pedido ${order.number}`,
      plainNote(where),
      plainItems(items),
      plainNote(HELP),
    ],
  );
}
