import { emailColor, emailFont } from "@mze-store/design-tokens/email";
import { renderToStaticMarkup } from "react-dom/server";

interface OperatorLetter {
  readonly subject: string;
  readonly paragraphs: ReadonlyArray<string>;
  readonly link: { readonly name: string; readonly href: string };
}

/** Writes an email to the people of the shop. It is work, so it has words and one link, and no pictures. */
export const writeToOperator = ({ subject, paragraphs, link }: OperatorLetter) => ({
  subject,
  html: `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <body
        style={{
          margin: 0,
          padding: 24,
          fontFamily: emailFont.body,
          fontSize: 16,
          lineHeight: "24px",
          color: emailColor.ink,
        }}
      >
        {paragraphs.map((paragraph) => (
          <p key={paragraph} style={{ margin: "0 0 16px", maxWidth: 560 }}>
            {paragraph}
          </p>
        ))}
        <a href={link.href} style={{ color: emailColor.leafDeep, fontWeight: 600 }}>
          {link.name}
        </a>
      </body>
    </html>,
  )}`,
  text: [...paragraphs, `${link.name}: ${link.href}`].join("\n\n"),
});
