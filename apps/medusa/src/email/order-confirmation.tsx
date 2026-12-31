import type { Confirmation } from "./confirmation";
import { drawings } from "./drawings";
import {
  HELP,
  Items,
  Notes,
  OrderNumber,
  plainNote,
  Progress,
  Totals,
  writeLetter,
} from "./letter";
import type { Note, Steps } from "./letter";

const detailOf = ({ variant, quantity }: Confirmation["lines"][number]) =>
  [variant, quantity > 1 && `${quantity} unidades`].filter(Boolean).join(" · ");

/** Writes the Order Confirmation. */
export function writeConfirmation({
  number,
  firstName,
  placedAt,
  currency,
  lines,
  delivery,
  total,
  tax,
}: Confirmation) {
  const money = new Intl.NumberFormat("es-ES", { style: "currency", currency });
  const { isPickup } = delivery;
  const title = `Gracias, ${firstName}.`;
  const lead = `Ya estamos preparando tu pedido. Te escribimos otra vez cuando ${
    isPickup ? "puedas recogerlo" : "salga de la tienda"
  }.`;
  const steps: Steps = [
    { name: "Preparando", day: placedAt },
    { name: isPickup ? "Listo" : "En camino", day: undefined },
    { name: isPickup ? "Recogido" : "Entregado", day: undefined },
  ];
  const items = lines.map((line) => ({
    name: line.name,
    detail: detailOf(line),
    price: money.format(line.price),
    picture: line.picture,
  }));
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
    lines: delivery.address,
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
        ...items.map(({ name, detail, price }) => `${name}${detail && `, ${detail}`}: ${price}`),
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
