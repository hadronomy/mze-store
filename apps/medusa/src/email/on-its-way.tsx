import { drawings } from "./drawings";
import {
  Button,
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

const FOLLOW = "Seguir el envío";

/** Tells a Shopper that a parcel left the shop. */
export function writeOnItsWay({ order, shippedAt, lines, isWholeOrder, trackingUrl }: Parcel) {
  const title = "Tu pedido va de\u00a0camino.";
  const lead = isWholeOrder
    ? "Acaba de salir de la tienda."
    : "Este paquete lleva una parte de tu pedido. Acaba de salir de la tienda.";
  const steps: Steps = [
    { name: "Preparando", day: order.placedAt },
    { name: "En camino", day: shippedAt },
    { name: "Entregado", day: undefined },
  ];
  const items = lines.map(inWords);
  const where: Note = { title: "Va a", lines: order.home };

  return writeLetter(
    {
      subject: `Tu pedido ${order.number} va de camino`,
      flower: drawings.bloom,
      title,
      lead,
      children: (
        <>
          <div style={{ height: trackingUrl ? 24 : 0 }} />
          {trackingUrl && <Button href={trackingUrl}>{FOLLOW}</Button>}
          <div style={{ height: 34 }} />
          <OrderNumber label="Pedido" number={order.number} />
          <Progress steps={steps} />
          <Items items={items} />
          <Notes notes={[where, HELP]} />
        </>
      ),
    },
    [
      `${title}\n${lead}`,
      ...(trackingUrl ? [`${FOLLOW}: ${trackingUrl}`] : []),
      `Pedido ${order.number}`,
      plainItems(items),
      plainNote(where),
      plainNote(HELP),
    ],
  );
}
