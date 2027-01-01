import type { InvoiceEncoded } from "@mze-store/odoo-bridge";
import { InvoiceSchema } from "@mze-store/odoo-bridge";
import { Schema } from "effect";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvoiceDocument } from "~/invoice/document";
import { renderInvoice } from "~/invoice/render";

const shop = {
  name: "MIZONA ECOLÓGICA",
  tax_id: "12345678Z",
  street: "Calle del Comercio 1",
  street2: null,
  zip: "38001",
  city: "Santa Cruz de Tenerife",
  province: "Santa Cruz de Tenerife",
  country: "España",
};

const simplified: InvoiceEncoded = {
  id: 1,
  number: "WEB/2027/00003",
  kind: "invoice",
  simplified: true,
  corrects: null,
  order_number: "482913",
  issued_on: "2027-01-01",
  issuer: shop,
  customer: { ...shop, name: "Carmen Pérez", tax_id: null },
  lines: [
    {
      name: "Jabón de aloe vera · 100 g",
      quantity: 3,
      tax_rate: "7.0000",
      unit_price: "3.2710",
      unit_total: "3.5000",
      base: "9.81",
      total: "10.50",
    },
  ],
  base: "9.81",
  taxes: [{ name: "IGIC", rate: "7.0000", base: "9.81", amount: "0.69" }],
  total: "10.50",
  payments: [{ label: "Tarjeta ···· 4242", on: "2027-01-01", amount: "10.50" }],
  pending: "0.00",
  verifactu_url: "https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=12345678Z",
};

const decode = Schema.decodeSync(InvoiceSchema);

/** What a reader sees, with one bar between two pieces of text. */
const textOf = (changes: Partial<InvoiceEncoded> = {}) =>
  renderToStaticMarkup(
    createElement(InvoiceDocument, { invoice: decode({ ...simplified, ...changes }) }),
  )
    .replaceAll(/<[^>]*>/g, "|")
    .replaceAll(/\|+/g, "|");

describe("the Invoice document", () => {
  it("shows a Shopper the prices of the shop, with the tax inside", () => {
    const text = textOf();

    expect(text).toContain("|QR tributario:|VERI*FACTU|Factura simplificada|WEB/2027/00003|");
    expect(text).toContain("|1 de enero de 2027|Pedido 482|913|");
    expect(text).toContain("|3|3,50|10,50|");
    expect(text).toContain("Los precios incluyen el IGIC");
    expect(text).toContain("|IGIC 7 %|0,69|Total|10,50 €|");
    expect(text).toContain("|Pendiente|0,00|");
  });

  it("shows a company the prices without the tax, and the rate of each line", () => {
    const company = { ...shop, name: "Herbolario Teide S.L.", tax_id: "B58378431" };
    const text = textOf({ simplified: false, customer: company });

    expect(text).toContain("|Factura|WEB/2027/00003|");
    expect(text).toContain("|Herbolario Teide S.L.|NIF B58378431|");
    expect(text).toContain("|3|3,27|7 %|9,81|");
    expect(text).toContain("Los precios no incluyen el IGIC");
  });

  it("takes everything back in a credit note", () => {
    const text = textOf({ kind: "credit_note", corrects: "WEB/2027/00003", number: "RWEB/1" });

    expect(text).toContain("|Factura rectificativa|RWEB/1|");
    expect(text).toContain("Corrige la factura WEB/2027/00003");
    expect(text).toContain("|−3|3,50|−10,50|");
    expect(text).toContain("|Total|−10,50 €|");
    expect(text).not.toContain("Pendiente");
  });

  it("has no code of the tax agency while Odoo has none", () => {
    expect(textOf({ verifactu_url: null })).not.toMatch(/QR|VERI/);
  });

  it("draws a PDF, also for a name in an alphabet that the font does not have", async () => {
    const customer = { ...simplified.customer, name: "Łukasz 李雷" };
    const pdf = await renderInvoice(decode({ ...simplified, customer }));

    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
  });
});
