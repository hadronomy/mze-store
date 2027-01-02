import type { Invoice } from "@mze-store/odoo-bridge";
import { renderInvoice } from "~/invoice/render";
import { titleOf } from "~/invoice/document";
import { drawings } from "./drawings";
import { Facts, HELP, Notes, plainNote, writeLetter } from "./letter";
import type { Note } from "./letter";

const MONEY = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
// Odoo sends a day and no time. Any zone but this one could turn it into the day before.
const DAY = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" });

/** What the file is called in the downloads of the Shopper. */
export const fileNameOf = (invoice: Invoice): string =>
  `${titleOf(invoice)} ${invoice.number.replaceAll("/", "-")}.pdf`;

/** Writes the email that brings an Invoice or a credit note. */
export async function writeInvoice(invoice: Invoice) {
  const { issuedOn, kind, number, orderNumber, payments } = invoice;
  const total = MONEY.format(Number(invoice.total));
  const isRefund = kind === "credit_note";
  const title = isRefund ? `Te devolvemos ${total}` : "Tu factura";
  const lead = isRefund
    ? "El dinero puede tardar unos días en aparecer. Te adjuntamos la factura rectificativa en PDF."
    : "Te la adjuntamos en PDF. No tienes que imprimirla.";
  const facts = [
    { name: "Pedido", value: orderNumber },
    { name: titleOf(invoice), value: number },
    { name: "Fecha", value: DAY.format(new Date(issuedOn)) },
    { name: isRefund ? "Importe" : "Total", value: total },
  ];
  const way: Note = {
    title: isRefund ? "El dinero vuelve a" : "Pagado con",
    lines: payments.map(({ label }) => label),
  };
  const letter = writeLetter(
    {
      subject: isRefund
        ? `Reembolso de ${total} de tu pedido ${orderNumber}`
        : `Factura de tu pedido ${orderNumber}`,
      flower: drawings.bloom,
      title,
      lead,
      children: (
        <>
          <Facts facts={facts} />
          <Notes notes={[way, HELP]} />
        </>
      ),
    },
    [
      `${title}\n${lead}`,
      facts.map(({ name, value }) => `${name}: ${value}`).join("\n"),
      plainNote(way),
      plainNote(HELP),
    ],
  );

  return {
    ...letter,
    attachments: [
      ...letter.attachments,
      {
        filename: fileNameOf(invoice),
        content: Buffer.from(await renderInvoice(invoice)).toString("base64"),
        content_type: "application/pdf",
        disposition: "attachment",
      },
    ],
  };
}
