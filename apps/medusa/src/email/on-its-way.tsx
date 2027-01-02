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

const AND = new Intl.ListFormat("es", { type: "conjunction" });

/** Two Orders can travel in one Parcel, and each of the two can have more on the shelf. */
const sayWhat = (isOne: boolean, isComplete: boolean) => {
  if (isOne) {
    const what = isComplete ? "Tu pedido" : "Una parte de tu pedido";

    return { what, goes: "va", lead: `${what} ya salió de la tienda.` };
  }

  return isComplete
    ? {
        what: "Tus pedidos",
        goes: "van",
        lead: "Tus pedidos ya salieron de la tienda, juntos en un solo paquete.",
      }
    : {
        what: "Una parte de tus pedidos",
        goes: "va",
        lead: "Una parte de tus pedidos ya salió de la tienda, en un solo paquete.",
      };
};

/** Tells a Shopper that a parcel left the shop. */
export function writeOnItsWay({ orders, home, shippedAt, lines, isComplete, trackingUrl }: Parcel) {
  const [order, ...others] = orders;
  const isOne = others.length === 0;
  const numbers = AND.format(orders.map(({ number }) => String(number)));
  const { what, goes, lead } = sayWhat(isOne, isComplete);
  const title = `Ya ${goes} de camino`;
  const label = isOne ? "Pedido" : "Pedidos";
  const steps: Steps = [
    { name: "Preparando", day: order.placedAt },
    { name: "En camino", day: shippedAt },
    { name: "Entregado", day: undefined },
  ];
  const items = lines.map(inWords);
  const where: Note = { title: "Dirección de entrega", lines: home };

  return writeLetter(
    {
      subject: `${what} ${numbers} ${goes} de camino`,
      flower: drawings.bloom,
      title,
      lead,
      children: (
        <>
          <div style={{ height: trackingUrl ? 24 : 0 }} />
          {trackingUrl && <Button href={trackingUrl}>{FOLLOW}</Button>}
          <div style={{ height: 34 }} />
          <OrderNumber label={label} number={order.number} />
          {others.map(({ id, number }) => (
            <OrderNumber key={id} number={number} />
          ))}
          <Progress steps={steps} />
          <Items items={items} />
          <Notes notes={[where, HELP]} />
        </>
      ),
    },
    [
      `${title}\n${lead}`,
      ...(trackingUrl ? [`${FOLLOW}: ${trackingUrl}`] : []),
      `${label} ${numbers}`,
      plainItems(items),
      plainNote(where),
      plainNote(HELP),
    ],
  );
}
