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

const TITLE = "Tu código para entrar";
const LEAD = "Escríbelo en la página donde lo pediste. Vale durante 5 minutos.";
const WARNING =
  "¿No lo has pedido tú? No tienes que hacer nada. Sin este código nadie puede entrar.";
const SECRET = "No se lo des a nadie: en la tienda nunca te lo vamos a pedir.";

const Letter = ({ code, subject }: { code: string; subject: string }) => (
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
                        {TITLE}
                      </h1>
                      <p style={text(16, 24)}>{LEAD}</p>
                      {/* The gap is only space, so a copy has the digits alone. */}
                      <p style={text(44, 52, { margin: "30px 0", fontWeight: 500 })}>
                        <span>{code.slice(0, 3)}</span>
                        <span style={{ paddingLeft: "0.24em" }}>{code.slice(3)}</span>
                      </p>
                      <p style={text(14, 20, { color: emailColor.inkMuted })}>
                        {WARNING} {SECRET}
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

/** The code is the first thing in the subject, so a notification on a phone shows it. */
export function writeCode(code: string): Omit<Mail, "to"> {
  const subject = `${code} es tu código de MIZONA ECOLÓGICA`;

  return {
    subject,
    html: `<!doctype html>${renderToStaticMarkup(<Letter code={code} subject={subject} />)}`,
    text: [TITLE, code, LEAD, `${WARNING} ${SECRET}`, "MIZONA ECOLÓGICA"].join("\n\n"),
  };
}
