import { drawings } from "./drawings";
import {
  HELP,
  inWords,
  Items,
  Notes,
  OrderNumber,
  Picture,
  plainItems,
  plainNote,
  Progress,
  writeLetter,
} from "./letter";
import type { Note, Steps } from "./letter";
import type { Parcel } from "./parcel";
import { pickupCode } from "./pickup-code";

/** Tells a Shopper that a parcel waits for them in the shop. */
export function writeReadyInShop({
  id,
  order,
  preparedAt,
  shop = [],
  lines,
  isWholeOrder,
}: Parcel) {
  const title = "Ya puedes recogerlo.";
  const lead = `${isWholeOrder ? "" : "Es una parte de tu pedido. "}Enseña este código en la tienda.`;
  const code = pickupCode(id);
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
          <div style={{ height: 6 }} />
          <Picture of={code} alt={`Código del pedido ${order.number}`} />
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
      // Nobody can scan text, so the number takes the place of the code.
      `${title}\nDinos este número en la tienda.`,
      `Pedido ${order.number}`,
      plainNote(where),
      plainItems(items),
      plainNote(HELP),
    ],
    [code],
  );
}
