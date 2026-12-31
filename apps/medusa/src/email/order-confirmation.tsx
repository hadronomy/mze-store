import type { Order } from "./order";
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
  Totals,
  writeLetter,
} from "./letter";
import type { Note, Steps } from "./letter";

/** Writes the Order Confirmation. */
export function writeConfirmation({
  number,
  firstName,
  placedAt,
  currency,
  lines,
  home,
  delivery,
  total,
  tax,
}: Order) {
  const money = new Intl.NumberFormat("es-ES", { style: "currency", currency });
  const isPickup = delivery.shop !== undefined;
  const title = `Gracias, ${firstName}.`;
  const lead = `Ya estamos preparando tu pedido. Te escribimos otra vez cuando ${
    isPickup ? "puedas recogerlo" : "salga de la tienda"
  }.`;
  const steps: Steps = [
    { name: "Preparando", day: placedAt },
    { name: isPickup ? "Listo" : "En camino", day: undefined },
    { name: isPickup ? "Recogido" : "Entregado", day: undefined },
  ];
  const items = lines.map((line) => ({ ...inWords(line), price: money.format(line.price) }));
  const amounts = {
    delivery: {
      name: delivery.name,
      price: delivery.price > 0 ? money.format(delivery.price) : "Gratis",
    },
    total: { name: "Total pagado", price: money.format(total) },
    tax: `Incluye ${money.format(tax.amount)} de ${tax.name}${
      tax.rate === undefined ? "" : ` (${tax.rate.toLocaleString("es-ES")} %)`
    }`,
  };
  const where: Note = {
    title: isPickup ? "Lo recoges en" : "Lo enviamos a",
    lines: delivery.shop ?? home,
  };
  const legal = "Este mensaje confirma tu pedido. No es una factura.";

  return writeLetter(
    {
      subject: `Tu pedido ${number} está confirmado`,
      flower: drawings.bud,
      title,
      lead,
      legal,
      children: (
        <>
          <div style={{ height: 34 }} />
          <OrderNumber label="Pedido" number={number} />
          <Progress steps={steps} />
          <Items items={items} />
          <Totals {...amounts} />
          <Notes notes={[where, HELP]} />
        </>
      ),
    },
    [
      `${title}\n${lead}`,
      `Pedido ${number}`,
      [
        plainItems(items),
        `${amounts.delivery.name}: ${amounts.delivery.price}`,
        `${amounts.total.name}: ${amounts.total.price}`,
        amounts.tax,
      ].join("\n"),
      plainNote(where),
      plainNote(HELP),
      legal,
    ],
  );
}
