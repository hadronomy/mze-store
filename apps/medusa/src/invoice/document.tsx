import { invoiceColor, lockup } from "@mze-store/design-tokens/invoice";
import { fontStack } from "@mze-store/design-tokens";
import type { Invoice, InvoiceParty } from "@mze-store/odoo-bridge";
import type { CSSProperties, ReactNode } from "react";
import { PageNumber, TotalPages } from "takumi-pdf/primitives";
import { encode } from "uqr";

/*
 * The Invoice, as the Shopper keeps it.
 *
 * Every number comes from Odoo, which declared it to the tax agency. This file
 * only writes them down: it adds nothing, and it knows nothing of the Order.
 *
 * All of it stands on five columns of 121 px with 19 px between them. The tax
 * agency wants its code between 30 and 40 mm wide, and 121 px are 32 mm.
 */
const CODE = 121;
const COLUMN = 140;
export const SIDE = 56.5;
/** What the tax agency wants above its code. */
const CAPTION = 20;

const { ink, line, muted, total: green } = invoiceColor;
const LINE = `1px solid ${line}`;
const QUIET: CSSProperties = { color: muted };
const SMALL: CSSProperties = { ...QUIET, fontSize: 11, lineHeight: "16px" };
const TITLE: CSSProperties = { fontSize: 25, letterSpacing: "-.022em", margin: 0 };
const BOLD: CSSProperties = { fontWeight: 600 };
const TEXT: CSSProperties = {
  fontFamily: fontStack.web.body,
  fontSize: 12.5,
  lineHeight: "20px",
  letterSpacing: "-.003em",
  color: ink,
};
const FIGURE: CSSProperties = {
  textAlign: "right",
  whiteSpace: "nowrap",
  fontVariantNumeric: "tabular-nums lining-nums",
};

const AMOUNT = new Intl.NumberFormat("es-ES", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});
const RATE = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
// Odoo sends a day and no time. Any zone but this one could turn it into the day before.
const DAY = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" });
const dayOf = (day: string) => DAY.format(new Date(day));
const percentOf = (rate: string) => `${RATE.format(Number(rate))} %`;

/** What the Invoice is called in Spain. */
export const titleOf = ({ kind, simplified }: Pick<Invoice, "kind" | "simplified">): string =>
  kind === "credit_note"
    ? "Factura rectificativa"
    : simplified
      ? "Factura simplificada"
      : "Factura";

const pictureOf = (svg: string) =>
  `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

/** Each row of the code is one path, so that no viewer shows gaps between the squares. */
const codeOf = (text: string): string => {
  const { data, size } = encode(text, { border: 0, ecc: "M" });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="${ink}" d="${path}"/></svg>`;
};

const TaxCode = ({ url }: { url: string }) => (
  <div style={{ position: "absolute", left: 0, top: 0, width: CODE, textAlign: "center" }}>
    <div style={{ ...SMALL, height: CAPTION }}>QR tributario:</div>
    <img
      alt="Código QR de la factura"
      src={pictureOf(codeOf(url))}
      style={{ display: "block", width: CODE, height: CODE }}
    />
    <div style={{ ...SMALL, paddingTop: 5 }}>VERI*FACTU</div>
  </div>
);

const Head = ({ invoice }: { invoice: Invoice }) => {
  const { corrects, issuedOn, number, orderNumber, verifactuUrl } = invoice;

  return (
    <div style={{ position: "relative", height: CAPTION + 184 }}>
      {verifactuUrl && <TaxCode url={verifactuUrl} />}
      <div
        style={{
          position: "absolute",
          left: verifactuUrl ? COLUMN : 0,
          top: CAPTION - 5,
          height: CODE + 5,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div>
          <h1 style={{ ...TITLE, ...BOLD, lineHeight: "28px" }}>{titleOf(invoice)}</h1>
          <div style={{ ...TITLE, ...QUIET, lineHeight: "30px" }}>{number}</div>
        </div>
        <div>
          <div>{dayOf(issuedOn)}</div>
          <div>
            {corrects ? (
              `Corrige la factura ${corrects}`
            ) : (
              // The gap is only space, so a copy has the digits alone.
              <>
                Pedido {orderNumber.slice(0, -3)}
                <span style={{ marginLeft: 3 }}>{orderNumber.slice(-3)}</span>
              </>
            )}
          </div>
        </div>
      </div>
      <img
        alt="MIZONA ECOLÓGICA"
        src={pictureOf(lockup)}
        style={{
          position: "absolute",
          right: 0,
          top: CAPTION,
          height: CODE,
          width: (CODE * 192.44) / 264.96,
        }}
      />
    </div>
  );
};

const Section = ({ name, children }: { name: string; children: ReactNode }) => (
  <section
    style={{
      position: "relative",
      borderTop: `1px solid ${ink}`,
      padding: `12px 0 24px ${COLUMN}px`,
    }}
  >
    <h2 style={{ position: "absolute", left: 0, top: 12, margin: 0, font: "inherit", ...BOLD }}>
      {name}
    </h2>
    {children}
  </section>
);

const Party = ({ name, of: party }: { name: string; of: InvoiceParty }) => {
  const street = [party.street, party.street2].filter(Boolean).join(", ");
  const place = [party.zip, party.city].filter(Boolean).join(" ");

  return (
    <Section name={name}>
      <div style={{ display: "flex" }}>
        <div style={{ width: 2 * COLUMN, paddingRight: 19, flexShrink: 0 }}>
          <div style={BOLD}>{party.name}</div>
          {party.taxId && <div>NIF {party.taxId}</div>}
        </div>
        <div>
          <div>{street}</div>
          <div>{place}</div>
        </div>
      </div>
    </Section>
  );
};

/** One line of a sum: what it is at the left, and how much at the right. */
const Sum = ({
  name,
  note,
  amount,
  style,
}: {
  name: string;
  note?: string;
  amount: string;
  style?: CSSProperties;
}) => (
  <div style={{ display: "flex", justifyContent: "space-between", ...style }}>
    <div>
      {name}
      {note && <span style={QUIET}>&ensp;{note}</span>}
    </div>
    <div style={FIGURE}>{amount}</div>
  </div>
);

/** The form of a Product, such as “100 g”, comes after the name and is quieter. */
const Goods = ({ name }: { name: string }) => {
  const [goods, ...form] = name.split(" · ");

  return (
    <>
      {goods}
      {form.length > 0 && (
        <span style={{ ...QUIET, whiteSpace: "nowrap" }}>&ensp;{form.join(" · ")}</span>
      )}
    </>
  );
};

const cell = (style: CSSProperties, isHead: boolean): CSSProperties => ({
  ...style,
  ...(isHead ? { ...QUIET, fontWeight: 400, padding: "0 0 9px" } : { padding: "9px 0" }),
  verticalAlign: "top",
});

/**
 * Writes an Invoice or a credit note. A credit note has the same amounts with a
 * minus, because it takes them back.
 *
 * A *factura simplificada* shows prices with the tax inside, as in the shop. A
 * *factura completa* shows them without, and the tax rate on each line.
 */
export function InvoiceDocument({ invoice }: { invoice: Invoice }) {
  const { customer, issuer, kind, lines, payments, pending, simplified, taxes, base, total } =
    invoice;
  const isRefund = kind === "credit_note";
  const money = (amount: string) =>
    `${isRefund && Number(amount) !== 0 ? "−" : ""}${AMOUNT.format(Number(amount))}`;
  const taxName = [...new Set(taxes.map(({ name }) => name))].join(" e ");
  const columns = [
    { name: "Descripción", width: undefined },
    { name: "Cant.", width: 62 },
    { name: "Precio", width: 80 },
    ...(simplified ? [] : [{ name: taxName, width: 62 }]),
    { name: "Importe", width: 90 },
  ];
  const rowOf = (item: Invoice["lines"][number]) => [
    <Goods key="name" name={item.name} />,
    isRefund ? `−${item.quantity}` : item.quantity,
    AMOUNT.format(Number(simplified ? item.unitTotal : item.unitPrice)),
    ...(simplified ? [] : [percentOf(item.taxRate)]),
    money(simplified ? item.total : item.base),
  ];

  return (
    <main lang="es" style={TEXT}>
      <Head invoice={invoice} />
      <Party name="Emisor" of={issuer} />
      <Party name="Cliente" of={customer} />
      <Section name={isRefund ? "Devolución" : "Compra"}>
        <table
          style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", margin: 0 }}
        >
          <thead>
            <tr>
              {columns.map(({ name, width }, index) => (
                <th
                  key={name}
                  style={{
                    ...cell(index === 0 ? { textAlign: "left" } : FIGURE, true),
                    width,
                    borderBottom: LINE,
                  }}
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((item, row) => (
              <tr
                key={`${item.name} ${row}`}
                style={{
                  breakInside: "avoid",
                  ...(row === lines.length - 1 && { breakAfter: "avoid" }),
                }}
              >
                {rowOf(item).map((value, index) => (
                  <td
                    key={columns[index]?.name}
                    style={{
                      ...cell(index === 0 ? { paddingRight: 12 } : FIGURE, false),
                      ...(row > 0 && { borderTop: LINE }),
                    }}
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <div style={{ breakInside: "avoid" }}>
        <Section name="Importe">
          <Sum
            name="Base imponible"
            note={`Los precios ${simplified ? "" : "no "}incluyen el ${taxName}`}
            amount={money(base)}
          />
          {taxes.map((tax) => (
            <Sum
              key={`${tax.name} ${tax.rate}`}
              name={`${tax.name} ${percentOf(tax.rate)}`}
              // With one rate this is the line above.
              {...(taxes.length > 1 && { note: `de ${money(tax.base)}` })}
              amount={money(tax.amount)}
              style={{ marginTop: 4 }}
            />
          ))}
          <Sum
            name="Total"
            amount={`${money(total)} €`}
            style={{
              ...BOLD,
              fontSize: 16,
              letterSpacing: "-.022em",
              color: green,
              borderTop: LINE,
              marginTop: 9,
              paddingTop: 9,
            }}
          />
        </Section>
        <Section name={isRefund ? "Reembolso" : "Pago"}>
          {payments.map(({ amount, label, on }, index) => (
            <Sum
              key={`${label} ${on} ${index}`}
              name={label}
              note={dayOf(on)}
              amount={money(amount)}
              {...(index > 0 && { style: { marginTop: 4 } })}
            />
          ))}
          {isRefund ? (
            <div style={{ ...QUIET, marginTop: 4 }}>
              El dinero puede tardar unos días en aparecer.
            </div>
          ) : (
            <Sum name="Pendiente" amount={money(pending)} style={{ marginTop: 4 }} />
          )}
        </Section>
      </div>
    </main>
  );
}

/** The foot of a page. It takes the whole width of the sheet, so it brings its own margins. */
export const Foot = ({ children }: { children: string }) => (
  <div
    style={{
      ...TEXT,
      ...SMALL,
      display: "flex",
      justifyContent: "space-between",
      width: "100%",
      padding: `0 ${SIDE}px`,
    }}
  >
    <span>{children}</span>
    <span>
      Página <PageNumber /> de <TotalPages />
    </span>
  </div>
);
