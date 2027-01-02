import { bloomPicture, emailColor, emailFont } from "@mze-store/design-tokens/email";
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
  /** What to do when somebody else is in the Account. As dark as the rest, because it matters most. */
  readonly warning?: string;
  readonly button?: { readonly label: string; readonly href: string };
  /** What a person can read and forget. */
  readonly note?: string;
}

const Letter = ({ subject, title, lead, code, warning, button, note }: Words) => (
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
            <td align="center" style={{ padding: "0 24px 48px" }}>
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
                      {/* It hangs from the edge of the page, and says nothing that the words do not. */}
                      <img
                        src="cid:bloom"
                        alt=""
                        width={bloomPicture.width}
                        height={bloomPicture.height}
                        style={{ display: "block", margin: "0 auto 22px" }}
                      />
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
                          margin: "14px 0 10px",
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
                      {warning && <p style={text(16, 24, { marginTop: 30 })}>{warning}</p>}
                      {/* Outlook draws no padding around a link, so the cell has the colour too. */}
                      {button && (
                        <table
                          role="presentation"
                          align="center"
                          cellPadding={0}
                          cellSpacing={0}
                          style={{ marginTop: 24 }}
                        >
                          <tbody>
                            <tr>
                              <td style={{ borderRadius: 4, backgroundColor: emailColor.leafDeep }}>
                                <a
                                  href={button.href}
                                  style={text(16, 22, {
                                    display: "inline-block",
                                    padding: "13px 24px",
                                    fontWeight: 600,
                                    textDecoration: "none",
                                    color: emailColor.paper,
                                  })}
                                >
                                  {button.label}
                                </a>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      )}
                      {note && (
                        <p
                          style={text(14, 20, {
                            marginTop: button ? 24 : warning ? 14 : 30,
                            color: emailColor.inkMuted,
                          })}
                        >
                          {note}
                        </p>
                      )}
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
  text: [
    words.title,
    words.lead,
    words.code,
    words.warning,
    words.button && `${words.button.label}: ${words.button.href}`,
    words.note,
    "MIZONA ECOLÓGICA",
  ]
    .filter((part) => part !== undefined)
    .join("\n\n"),
  pictures: [{ name: "bloom", png: bloomPicture.png }],
});
