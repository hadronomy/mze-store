import { emailColor, emailFont } from "@mze-store/design-tokens/email";
import type { CSSProperties, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { attached, drawings } from "./drawings";
import type { Drawing } from "./drawings";
import type { Order } from "./order";

const text = (size: number, leading: number, more: CSSProperties = {}): CSSProperties => ({
  fontFamily: emailFont.body,
  fontSize: size,
  lineHeight: `${leading}px`,
  color: emailColor.ink,
  ...more,
});

const BODY = text(16, 24);
const NAME = text(16, 24, { fontWeight: 600 });
const QUIET = text(16, 24, { color: emailColor.inkMuted });
const SMALL = text(14, 20, { color: emailColor.inkMuted });
const LINE = `1px solid ${emailColor.line}`;

/** The clock of the shop, so that a day is the one on its papers. */
const DAY = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  timeZone: "Atlantic/Canary",
});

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

export const Picture = ({ of: { name, width, height }, alt }: { of: Drawing; alt: string }) => (
  <img
    src={`cid:${name}`}
    alt={alt}
    width={width}
    height={height}
    style={{ display: "block", margin: "0 auto", width: "100%", maxWidth: width, height: "auto" }}
  />
);

/** Two groups of three are easy to read aloud. The gap is only space, so a copy has the digits alone. */
export const OrderNumber = ({ number, label }: { number: number; label?: string }) => {
  const digits = String(number);

  return (
    <div style={{ textAlign: "center" }}>
      {label && <div style={SMALL}>{label}</div>}
      <div style={text(32, 40, { fontWeight: 500, letterSpacing: "-0.01em" })}>
        <span>{digits.slice(0, -3)}</span>
        <span style={{ paddingLeft: "0.24em" }}>{digits.slice(-3)}</span>
      </div>
    </div>
  );
};

/** Outlook draws no padding around a link, so the cell has the colour too. */
export const Button = ({ href, children }: { href: string; children: ReactNode }) => (
  <table role="presentation" align="center" cellPadding={0} cellSpacing={0}>
    <tbody>
      <tr>
        <td style={{ borderRadius: 4, backgroundColor: emailColor.leafDeep }}>
          <a
            href={href}
            style={text(16, 22, {
              display: "inline-block",
              padding: "13px 24px",
              fontWeight: 600,
              textDecoration: "none",
              color: emailColor.paper,
            })}
          >
            {children}
          </a>
        </td>
      </tr>
    </tbody>
  </table>
);

/** One part of the way of an Order, and the day it began. No day: it did not happen yet. */
export interface Step {
  readonly name: string;
  readonly day: Date | undefined;
}

export type Steps = readonly [Step, Step, Step];

const Rail = ({ isDone, isDrawn }: { isDone: boolean; isDrawn: boolean }) => (
  <td style={{ verticalAlign: "middle" }}>
    <div
      style={{
        height: 2,
        lineHeight: "2px",
        fontSize: 1,
        backgroundColor: isDrawn ? (isDone ? emailColor.leaf : emailColor.line) : undefined,
      }}
    >
      {"\u00a0"}
    </div>
  </td>
);

/** The drop, the leaf and the flower of the mandala, joined by a line. */
export const Progress = ({ steps }: { steps: Steps }) => {
  const [, second] = steps;
  const icons = [
    drawings.drop,
    second.day ? drawings.leaf : drawings.leafLater,
    drawings.flowerLater,
  ];
  const now = steps.findLastIndex(({ day }) => day !== undefined);

  return (
    <Table style={{ tableLayout: "fixed", margin: "34px 0 28px" }}>
      <tr>
        {steps.map(({ name, day }, index) => (
          <td key={name} width="33%" align="center" style={{ verticalAlign: "top" }}>
            <Table>
              <tr>
                <Rail isDrawn={index > 0} isDone={index <= now} />
                <td width={46}>
                  <Picture of={icons[index] ?? drawings.flowerLater} alt="" />
                </td>
                <Rail isDrawn={index < steps.length - 1} isDone={index < now} />
              </tr>
            </Table>
            <div style={{ ...(index === now ? NAME : QUIET), paddingTop: 8 }}>{name}</div>
            {day && <div style={SMALL}>{DAY.format(day)}</div>}
          </td>
        ))}
      </tr>
    </Table>
  );
};

/** One thing in an Order, in words. */
export interface Item {
  readonly name: string;
  readonly detail: string;
  readonly picture: string | undefined;
  readonly price?: string;
}

export const inWords = ({ name, variant, quantity, picture }: Order["lines"][number]): Item => ({
  name,
  detail: [variant, quantity > 1 && `${quantity} unidades`].filter(Boolean).join(" · "),
  picture,
});

/** The tile keeps its place when a mail client hides pictures. */
const Tile = ({ source }: { source: string | undefined }) => (
  <div
    style={{
      width: 70,
      height: 70,
      border: "1px solid rgba(29, 26, 20, 0.09)",
      borderRadius: 4,
      overflow: "hidden",
      backgroundColor: emailColor.paperRaised,
    }}
  >
    {source && (
      // The name of the Product is beside it, so the picture says nothing new.
      <img
        src={source}
        alt=""
        width={70}
        height={70}
        style={{ display: "block", objectFit: "cover" }}
      />
    )}
  </div>
);

export const Items = ({ items }: { items: ReadonlyArray<Item> }) => (
  <Table style={{ borderBottom: LINE }}>
    {items.map(({ name, detail, price, picture }, index) => (
      <tr key={index}>
        <td width={92} style={{ padding: "14px 0", borderTop: LINE }}>
          <Tile source={picture} />
        </td>
        <td style={{ padding: "14px 0", borderTop: LINE }}>
          <div style={NAME}>{name}</div>
          {detail && <div style={QUIET}>{detail}</div>}
        </td>
        {price && (
          <td
            align="right"
            style={{ ...BODY, padding: "14px 0 14px 16px", borderTop: LINE, whiteSpace: "nowrap" }}
          >
            {price}
          </td>
        )}
      </tr>
    ))}
  </Table>
);

interface Amount {
  readonly name: string;
  readonly price: string;
}

export const Totals = ({
  delivery,
  total,
  tax,
}: {
  delivery: Amount;
  total: Amount;
  tax: string;
}) => (
  <Table style={{ marginTop: 16 }}>
    {[
      { ...delivery, label: QUIET, amount: BODY },
      {
        ...total,
        label: text(20, 28, { fontWeight: 600 }),
        amount: text(20, 28, { fontWeight: 600 }),
      },
    ].map(({ name, price, label, amount }) => (
      <tr key={name}>
        <td style={{ ...label, padding: "3px 0" }}>{name}</td>
        <td align="right" style={{ ...amount, padding: "3px 0 3px 16px", whiteSpace: "nowrap" }}>
          {price}
        </td>
      </tr>
    ))}
    <tr>
      <td colSpan={2} style={{ ...SMALL, padding: "3px 0" }}>
        {tax}
      </td>
    </tr>
  </Table>
);

/** What a paper says, one fact on each line. */
export const Facts = ({
  facts,
}: {
  facts: ReadonlyArray<{ readonly name: string; readonly value: string }>;
}) => (
  <Table style={{ marginTop: 34, borderBottom: LINE }}>
    {facts.map(({ name, value }) => (
      <tr key={name}>
        <td style={{ ...QUIET, padding: "11px 0", borderTop: LINE }}>{name}</td>
        <td align="right" style={{ ...BODY, padding: "11px 0 11px 16px", borderTop: LINE }}>
          {value}
        </td>
      </tr>
    ))}
  </Table>
);

/** A short title with some lines below. */
export interface Note {
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}

/** The same in every email: a reply reaches a person. */
export const HELP: Note = {
  title: "¿Necesitas ayuda?",
  lines: ["Responde a este correo.", "Te atenderemos lo antes posible."],
};

/** Two notes side by side, and one above the other on a phone. */
export const Notes = ({ notes }: { notes: readonly [Note, Note] }) => (
  <Table style={{ marginTop: 32 }}>
    <tr>
      {notes.map(({ title, lines }, index) => (
        <td
          key={title}
          className="note"
          width="50%"
          style={{ verticalAlign: "top", padding: index === 0 ? "0 24px 20px 0" : "0 0 20px" }}
        >
          <div style={NAME}>{title}</div>
          {lines.map((line) => (
            <div key={line} style={QUIET}>
              {line}
            </div>
          ))}
        </td>
      ))}
    </tr>
  </Table>
);

const ON_A_PHONE = `@media (max-width: 480px) {
  .page { padding: 0 24px !important }
  .title { font-size: 36px !important; line-height: 42px !important }
  .note { display: block !important; width: 100% !important }
}`;

interface Letter {
  readonly subject: string;
  readonly flower: Drawing;
  readonly title: string;
  readonly lead: string;
  /** Below the brand name, at the very end. */
  readonly legal?: string;
  readonly children: ReactNode;
}

const Page = ({ subject, flower, title, lead, legal, children }: Letter) => (
  <html lang="es">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <meta name="color-scheme" content="light" />
      {/* Six digits look like a phone number to an iPhone. */}
      <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
      <title>{subject}</title>
      <style>{ON_A_PHONE}</style>
    </head>
    <body style={{ margin: 0, padding: 0, backgroundColor: emailColor.paper }}>
      <Table style={{ backgroundColor: emailColor.paper }}>
        <tr>
          <td align="center">
            <Table style={{ maxWidth: 600 }}>
              <tr>
                <td align="center" style={text(20, 28, { color: emailColor.leafDeep })}>
                  <Picture of={flower} alt="" />
                </td>
              </tr>
              <tr>
                <td className="page" align="left" style={{ padding: "0 44px" }}>
                  <h1
                    className="title"
                    style={{
                      margin: "22px 0 14px",
                      fontFamily: emailFont.display,
                      fontSize: 44,
                      lineHeight: "48px",
                      fontWeight: 400,
                      letterSpacing: "-0.01em",
                      textAlign: "center",
                      textWrap: "balance",
                      color: emailColor.ink,
                    }}
                  >
                    {title}
                  </h1>
                  <p
                    style={text(18, 27, {
                      margin: "0 auto",
                      maxWidth: 400,
                      textAlign: "center",
                      textWrap: "balance",
                    })}
                  >
                    {lead}
                  </p>
                  {children}
                  <p style={{ ...SMALL, margin: "40px 0 44px", textAlign: "center" }}>
                    <span
                      style={{
                        color: emailColor.leafDeep,
                        fontWeight: 600,
                        letterSpacing: "0.04em",
                      }}
                    >
                      MIZONA ECOLÓGICA
                    </span>
                    {legal && (
                      <>
                        <br />
                        {legal}
                      </>
                    )}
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

/**
 * Turns a letter into an email, with a plain version for a client that shows no HTML.
 *
 * `own` are the drawings that exist for this letter alone.
 */
export function writeLetter(
  letter: Letter,
  plain: ReadonlyArray<string>,
  own: ReadonlyArray<Drawing> = [],
) {
  const html = `<!doctype html>${renderToStaticMarkup(<Page {...letter} />)}`;

  return {
    content: {
      subject: letter.subject,
      html,
      text: [...plain, "MIZONA ECOLÓGICA"].join("\n\n"),
    },
    attachments: attached(
      [...Object.values(drawings), ...own].filter(({ name }) => html.includes(`"cid:${name}"`)),
    ),
  };
}

/** Some items as plain text, one on each line. */
export const plainItems = (items: ReadonlyArray<Item>) =>
  items
    .map(
      ({ name, detail, price }) =>
        `${detail ? `${name}, ${detail}` : name}${price ? `: ${price}` : ""}`,
    )
    .join("\n");

/** A note as plain text. */
export const plainNote = ({ title, lines }: Note) => [title, ...lines].join("\n");
