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
  orders: [order],
  preparedAt,
  shop = [],
  lines,
  isComplete,
}: Parcel) {
  const title = "Ya puedes recogerlo";
  const what = isComplete ? "Tu pedido" : "Una parte de tu pedido";
  const part = isComplete ? "" : "Es una parte de tu pedido. ";
  const code = pickupCode(id);
  const steps: Steps = [
    { name: "Preparando", day: order.placedAt },
    { name: "Listo", day: preparedAt },
    { name: "Recogido", day: undefined },
  ];
  const items = lines.map(inWords);
  const where: Note = { title: "Recogida en la tienda", lines: shop };

  return writeLetter(
    {
      subject: `${what} ${order.number} te espera en la tienda`,
      flower: drawings.bloom,
      title,
      lead: `${part}Enseña este código QR en la tienda. ¿No\u00a0lo\u00a0ves? Dinos el número de pedido.`,
      children: (
        <>
          <div style={{ height: 6 }} />
          <Picture of={code} alt={"Código QR para recoger este paquete"} />
          <OrderNumber label="Pedido" number={order.number} />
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
      `${title}\n${part}Dinos el número de pedido en la tienda.`,
      `Pedido ${order.number}`,
      plainNote(where),
      plainItems(items),
      plainNote(HELP),
    ],
    [code],
  );
}
