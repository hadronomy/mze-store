import type { MedusaContainer } from "@medusajs/framework/types";
import { emailColor, emailFont } from "@mze-store/design-tokens/email";
import { renderToStaticMarkup } from "react-dom/server";
import { dayOf } from "./place";
import type { Line } from "./place";
import { PLACES } from "./places";
import type { PlaceName } from "./places";
import { traceOf } from "./trace";

const STYLE = `
  body { max-width: 680px; margin: 0 auto; padding: 56px 24px; background: ${emailColor.paper};
    color: ${emailColor.ink}; font: 16px/24px ${emailFont.body} }
  h1 { margin: 0 0 8px; font: 400 40px/46px ${emailFont.display}; letter-spacing: -0.01em }
  h2 { margin: 44px 0 0; font: 600 20px/28px ${emailFont.body} }
  p { margin: 0; max-width: 60ch; color: ${emailColor.inkMuted} }
  dl { display: grid; grid-template-columns: 190px 1fr; gap: 4px 20px; margin: 12px 0 0;
    padding-top: 12px; border-top: 1px solid ${emailColor.line}; break-inside: avoid }
  dt { color: ${emailColor.inkMuted} }
  dd { margin: 0; overflow-wrap: anywhere }
  footer { margin-top: 56px; font-size: 14px; font-weight: 600; letter-spacing: 0.04em; color: ${emailColor.leafDeep} }
  @media (max-width: 520px) { dl { grid-template-columns: 1fr; gap: 0 } dd { margin-bottom: 8px } }
  @media print { body { padding: 0; background: none } }`;

/** What a person calls each place, in the order that they read it. */
const TITLES = new Map<string, string>(
  Object.entries({
    customers: "Quién eres",
    account: "Tu cuenta",
    orders: "Tus pedidos",
    parcels: "Tus paquetes",
    emails: "Los correos que te enviamos",
    carts: "Tus carritos",
    payers: "Tu ficha en Stripe",
  } satisfies Record<PlaceName, string>),
);

/** What the law wants a person to read beside their data: why, who else, how long, and their rights. */
const ABOUT: ReadonlyArray<Line> = [
  ["Para qué", "Para venderte, entregarte y facturarte tus pedidos."],
  [
    "Quién más los tiene",
    "Stripe, que cobra; la empresa que lleva el paquete; y Resend, que envía nuestros correos.",
  ],
  [
    "Cuánto tiempo",
    "Tus pedidos, 3 años. Un carrito sin comprar, 30 días. Tus facturas, el tiempo que pide la ley; llevan tu nombre, tu dirección y tu NIF, si nos lo diste.",
  ],
  [
    "Qué puedes pedir",
    "Que corrijamos tus datos, que los borremos o que dejemos de usarlos. Escríbenos.",
  ],
  ["Si no estás de acuerdo", "Puedes reclamar ante la Agencia Española de Protección de Datos."],
];

const Thing = ({ lines }: { lines: ReadonlyArray<Line> }) => (
  <dl>
    {lines.flatMap(([name, value], index) =>
      value ? [<dt key={`name-${index}`}>{name}</dt>, <dd key={`value-${index}`}>{value}</dd>] : [],
    )}
  </dl>
);

/**
 * Everything that the shop has about a person, as one page that they can read and print.
 *
 * It needs no program, and it asks nothing from the internet.
 */
export async function writeDataCopy(container: MedusaContainer, customerId: string, now: Date) {
  const trace = await traceOf(container, customerId);
  const things = new Map<string, ReadonlyArray<ReadonlyArray<Line>>>(
    await Promise.all(
      PLACES.map(async ({ name, read }) => [name, await read(container, trace)] as const),
    ),
  );
  const sections = [...TITLES].flatMap(([name, title]) => {
    const found = things.get(name) ?? [];

    return found.length > 0 ? [{ name, title, found }] : [];
  });

  return `<!doctype html>${renderToStaticMarkup(
    <html lang="es">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Tus datos en MIZONA ECOLÓGICA</title>
        <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      </head>
      <body>
        <h1>Tus datos</h1>
        <p>Todo lo que la tienda en línea sabe de ti el {dayOf(now)}.</p>
        {sections.map(({ name, title, found }) => (
          <section key={name}>
            <h2>{title}</h2>
            {found.map((lines, index) => (
              <Thing key={index} lines={lines} />
            ))}
          </section>
        ))}
        <section>
          <h2>Cómo usamos tus datos</h2>
          <Thing lines={ABOUT} />
        </section>
        <footer>MIZONA ECOLÓGICA</footer>
      </body>
    </html>,
  )}`;
}
