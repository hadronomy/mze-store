import { emailColor, emailFont, emailMark } from "@mze-store/design-tokens/email";
import type { CSSProperties, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Confirmation } from "./confirmation";

const MARK = "mark";

const text = (size: number, leading: number, more: CSSProperties = {}): CSSProperties => ({
  fontFamily: emailFont.body,
  fontSize: size,
  lineHeight: `${leading}px`,
  color: emailColor.ink,
  ...more,
});

const BODY = text(16, 24);
const QUIET = text(16, 24, { color: emailColor.inkMuted });
const SMALL = text(14, 20, { color: emailColor.inkMuted });
const LINE = `1px solid ${emailColor.line}`;

/** The words of an Order Confirmation, which the picture version and the plain one share. */
const wordsOf = ({ placedAt, currency, lines, delivery, total, tax, ...order }: Confirmation) => {
  const money = new Intl.NumberFormat("es-ES", { style: "currency", currency });
  const day = new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    // The clock of the shop, so that the day is the one on its papers.
    timeZone: "Atlantic/Canary",
  });

  return {
    title: `Tu pedido ${order.number} está confirmado`,
    thanks: `Gracias, ${order.firstName}.`,
    received: "Ya tenemos tu pedido.",
    now: "Lo estamos preparando en la tienda.",
    number: `Pedido ${order.number}`,
    day: day.format(placedAt),
    lines: lines.map(({ name, variant, quantity, price, picture }) => ({
      name,
      detail: [variant, quantity > 1 && `${quantity} unidades`].filter(Boolean).join(", "),
      price: money.format(price),
      picture,
    })),
    delivery: {
      name: delivery.name,
      price: delivery.price > 0 ? money.format(delivery.price) : "Gratis",
    },
    total: { name: "Total pagado", price: money.format(total) },
    tax: `Incluye ${money.format(tax.amount)} de ${tax.name}${
      tax.rate === undefined ? "" : ` (${tax.rate.toLocaleString("es-ES")} %)`
    }`,
    where: {
      title: delivery.isPickup ? "Recógelo en:" : "Lo enviamos a:",
      address: delivery.address,
    },
    legal: "Este mensaje confirma tu pedido. No es una factura.",
    help: "¿Algo no está bien? Responde a este correo y te ayudamos.",
  };
};

type Words = ReturnType<typeof wordsOf>;

/** Outlook has no flexbox and no grid, so every layout in an email is a table. */
const Table = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <table
    role="presentation"
    width="100%"
    cellPadding={0}
    cellSpacing={0}
    style={{ borderCollapse: "collapse", ...style }}
  >
    <tbody>{children}</tbody>
  </table>
);

const Row = ({ name, price, style }: { name: string; price: string; style: CSSProperties }) => (
  <tr>
    <td style={{ ...style, padding: "4px 0" }}>{name}</td>
    <td
      align="right"
      style={{
        ...BODY,
        ...style,
        color: emailColor.ink,
        padding: "4px 0 4px 16px",
        whiteSpace: "nowrap",
      }}
    >
      {price}
    </td>
  </tr>
);

/** The tile keeps its place when a mail client hides pictures. */
const Picture = ({ source }: { source: string | undefined }) => (
  <div
    style={{
      width: 56,
      height: 56,
      borderRadius: 6,
      overflow: "hidden",
      backgroundColor: emailColor.paperRaised,
    }}
  >
    {source && (
      // The name of the Product is beside it, so the picture says nothing new.
      <img
        src={source}
        alt=""
        width={56}
        height={56}
        style={{ display: "block", objectFit: "cover" }}
      />
    )}
  </div>
);

const Message = ({ words }: { words: Words }) => (
  <html lang="es">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <meta name="color-scheme" content="light" />
      <title>{words.title}</title>
      <style>{"@media (max-width: 480px) { .page { padding: 24px 20px !important } }"}</style>
    </head>
    <body style={{ margin: 0, padding: 0, backgroundColor: emailColor.paper }}>
      <Table style={{ backgroundColor: emailColor.paper }}>
        <tr>
          <td align="center">
            <Table style={{ maxWidth: 560 }}>
              <tr>
                <td className="page" align="left" style={{ padding: "32px 36px" }}>
                  <img
                    src={`cid:${MARK}`}
                    alt="Mizona Ecológica"
                    width={34}
                    height={34}
                    style={{ display: "block" }}
                  />
                  <h1
                    style={{
                      margin: "20px 0 12px",
                      fontFamily: emailFont.display,
                      fontSize: 32,
                      lineHeight: "38px",
                      fontWeight: 400,
                      color: emailColor.ink,
                    }}
                  >
                    {words.thanks}
                    <br />
                    {words.received}
                  </h1>
                  <p style={{ ...BODY, margin: "0 0 26px" }}>{words.now}</p>

                  <Table>
                    <tr>
                      <td style={{ ...BODY, fontWeight: 600, paddingBottom: 12 }}>
                        {words.number}
                      </td>
                      <td align="right" style={{ ...QUIET, paddingBottom: 12 }}>
                        {words.day}
                      </td>
                    </tr>
                  </Table>

                  <Table style={{ borderTop: LINE, borderBottom: LINE }}>
                    {words.lines.map(({ name, detail, price, picture }, index) => (
                      <tr key={index}>
                        <td width={72} style={{ padding: "12px 0" }}>
                          <Picture source={picture} />
                        </td>
                        <td style={{ ...BODY, padding: "12px 0" }}>
                          {name}
                          {detail && (
                            <>
                              <br />
                              <span style={QUIET}>{detail}</span>
                            </>
                          )}
                        </td>
                        <td
                          align="right"
                          style={{ ...BODY, padding: "12px 0 12px 16px", whiteSpace: "nowrap" }}
                        >
                          {price}
                        </td>
                      </tr>
                    ))}
                  </Table>

                  <Table style={{ marginTop: 8 }}>
                    <Row {...words.delivery} style={QUIET} />
                    <Row {...words.total} style={text(18, 26, { fontWeight: 600 })} />
                  </Table>
                  <p style={{ ...SMALL, margin: 0 }}>{words.tax}</p>

                  <p style={{ ...BODY, margin: "24px 0 0" }}>
                    {words.where.title}
                    {words.where.address.map((line) => (
                      <span key={line} style={QUIET}>
                        <br />
                        {line}
                      </span>
                    ))}
                  </p>
                  <p style={{ ...SMALL, margin: "26px 0 0" }}>
                    {words.legal}
                    <br />
                    {words.help}
                  </p>
                </td>
              </tr>
            </Table>
          </td>
        </tr>
      </Table>
    </body>
  </html>
);

const plain = ({ lines, delivery, total, where, ...words }: Words) =>
  [
    `${words.thanks} ${words.received}\n${words.now}`,
    `${words.number}, ${words.day}`,
    [
      ...lines.map(
        ({ name, detail, price }) => `${detail ? `${name}, ${detail}` : name}: ${price}`,
      ),
      `${delivery.name}: ${delivery.price}`,
      `${total.name}: ${total.price}`,
      words.tax,
    ].join("\n"),
    [where.title, ...where.address].join("\n"),
    `${words.legal}\n${words.help}`,
  ].join("\n\n");

/** Writes the Order Confirmation as an email, with a plain version for a client that shows no HTML. */
export function writeConfirmation(confirmation: Confirmation) {
  const words = wordsOf(confirmation);

  return {
    content: {
      subject: words.title,
      html: `<!doctype html>${renderToStaticMarkup(<Message words={words} />)}`,
      text: plain(words),
    },
    attachments: [
      {
        id: MARK,
        filename: "mizona-ecologica.png",
        content: emailMark,
        content_type: "image/png",
        disposition: "inline",
      },
    ],
  };
}
