import { emailColor, emailFont } from "@mze-store/design-tokens/email";
import type { CSSProperties } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Mail } from "./mail";

const text = (size: number, leading: number, more: CSSProperties = {}): CSSProperties => ({
  margin: 0,
  fontFamily: emailFont.body,
  fontSize: size,
  lineHeight: `${leading}px`,
  color: emailColor.ink,
  ...more,
});

export interface Words {
  readonly subject: string;
  readonly title: string;
  readonly lead: string;
  /** Six digits, large, in the middle. */
  readonly code?: string;
  /** What to do if it was somebody else. */
  readonly note: string;
}

const Letter = ({ subject, title, lead, code, note }: Words) => (
  <html lang="es">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <meta name="color-scheme" content="light" />
      {/* Six digits look like a phone number to an iPhone. */}
      <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
      <title>{subject}</title>
    </head>
    <body style={{ margin: 0, padding: 0, backgroundColor: emailColor.paper }}>
      <table
        role="presentation"
        width="100%"
        cellPadding={0}
        cellSpacing={0}
        style={{ backgroundColor: emailColor.paper }}
      >
        <tbody>
          <tr>
            <td align="center" style={{ padding: "48px 24px" }}>
              <table
                role="presentation"
                width="100%"
                cellPadding={0}
                cellSpacing={0}
                style={{ maxWidth: 420 }}
              >
                <tbody>
                  <tr>
                    <td align="center">
                      <p
                        style={text(14, 20, {
                          color: emailColor.leafDeep,
                          fontWeight: 600,
                          letterSpacing: "0.04em",
                        })}
                      >
                        MIZONA ECOLÓGICA
                      </p>
                      <h1
                        style={text(32, 38, {
                          margin: "28px 0 10px",
                          fontFamily: emailFont.display,
                          fontWeight: 400,
                        })}
                      >
                        {title}
                      </h1>
                      <p style={text(16, 24)}>{lead}</p>
                      {/* The gap is only space, so a copy has the digits alone. */}
                      {code && (
                        <p style={text(44, 52, { margin: "30px 0 0", fontWeight: 500 })}>
                          <span>{code.slice(0, 3)}</span>
                          <span style={{ paddingLeft: "0.24em" }}>{code.slice(3)}</span>
                        </p>
                      )}
                      <p style={text(14, 20, { marginTop: 30, color: emailColor.inkMuted })}>
                        {note}
                      </p>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </body>
  </html>
);

/** The same words twice: as a page, and plain for a mail client without HTML. */
export const write = (words: Words): Omit<Mail, "to"> => ({
  subject: words.subject,
  html: `<!doctype html>${renderToStaticMarkup(<Letter {...words} />)}`,
  text: [words.title, words.code, words.lead, words.note, "MIZONA ECOLÓGICA"]
    .filter((part) => part !== undefined)
    .join("\n\n"),
});
