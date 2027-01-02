import { bloom, emailColor, emailFont } from "@mze-store/design-tokens/email";
import { renderToStaticMarkup } from "react-dom/server";

interface Page {
  readonly title: string;
  readonly lead: string;
  /** The name of the one button, when there is something to press. */
  readonly action?: string;
}

const STYLE = `
  body { margin: 0; display: grid; justify-items: center; padding: 0 24px 44px; text-align: center;
    background: ${emailColor.paper}; color: ${emailColor.ink}; font: 18px/27px ${emailFont.body} }
  svg { display: block; width: min(480px, 100vw - 48px); height: auto }
  h1 { margin: 22px 0 14px; font: 400 clamp(36px, 9vw, 44px)/1.1 ${emailFont.display};
    letter-spacing: -0.01em; text-wrap: balance }
  p { margin: 0; max-width: 400px; text-wrap: pretty }
  form { margin-top: 28px }
  button { appearance: none; border: 0; border-radius: 4px; padding: 13px 24px; cursor: pointer;
    font: 600 16px/22px ${emailFont.body}; color: ${emailColor.paper}; background: ${emailColor.leafDeep} }
  button:hover { background: ${emailColor.ink} }
  button:focus-visible { outline: 2px solid ${emailColor.leafDeep}; outline-offset: 3px }
  footer { margin-top: 44px; font-size: 14px; line-height: 20px; font-weight: 600;
    letter-spacing: 0.04em; color: ${emailColor.leafDeep} }`;

/**
 * A page of its own, in the style of the letter that leads to it.
 *
 * It has no script, and the button is a form. A mail scanner opens every link and presses none.
 */
export const drawPage = ({ title, lead, action }: Page) =>
  `<!doctype html>${renderToStaticMarkup(
    <html lang="es">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{`${title} · MIZONA ECOLÓGICA`}</title>
        <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      </head>
      <body>
        <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: bloom }} />
        <h1>{title}</h1>
        <p>{lead}</p>
        {action && (
          <form method="post">
            <button type="submit">{action}</button>
          </form>
        )}
        <footer>MIZONA ECOLÓGICA</footer>
      </body>
    </html>,
  )}`;
