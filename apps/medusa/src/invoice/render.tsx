import { fontFile, fontStack } from "@mze-store/design-tokens";
import type { Invoice } from "@mze-store/odoo-bridge";
import { readFile } from "node:fs/promises";
import { render } from "takumi-pdf";
import { Foot, InvoiceDocument, SIDE, titleOf } from "./document";

/** Read once, because every Invoice needs the same few files. */
const fonts = Promise.all(
  fontFile
    .filter(({ family }) => fontStack.web.body.includes(`"${family}"`))
    .map(async ({ family, source }) => ({
      name: family,
      data: await readFile(require.resolve(source)),
    })),
);

/**
 * Draws an Invoice as a PDF.
 *
 * Nobody keeps the result: the next reader gets a new one from what Odoo says
 * then. See ADR-0018.
 */
export async function renderInvoice(invoice: Invoice): Promise<Uint8Array> {
  const title = `${titleOf(invoice)} ${invoice.number}`;
  const advice =
    invoice.kind === "invoice" ? "Para cambios y devoluciones, trae esta factura a la tienda." : "";

  return render(<InvoiceDocument invoice={invoice} />, {
    size: "a4",
    margin: { top: 40, right: SIDE, bottom: 84, left: SIDE },
    footer: <Foot>{title}</Foot>,
    // The first page says at the top what it is, and the others say it here.
    pages: { first: { footer: <Foot>{advice}</Foot> } },
    fonts: await fonts,
    lang: "es",
    // A blind reader hears the headings, the table, and what the pictures are.
    tagged: "ua1",
    metadata: {
      title,
      creationDate: invoice.issuedOn,
    },
    // A name in another alphabet must not stop an Invoice.
    uncoveredText: "blank",
  });
}
