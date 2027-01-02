import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

/**
 * Puts our cards where people look. Medusa shows a widget below its own JSON card.
 *
 * It is only the layout that an Operator starts with: each one can set their own on the page, and a
 * shared layout that somebody saved stays.
 *
 * The id of a widget gets the prefix `widget:`, and a card that is absent here has the order 0.
 */
export async function arrangePage(
  container: MedusaContainer,
  page: string,
  widgets: Readonly<Record<string, { readonly order: number }>>,
): Promise<void> {
  const settings = container.resolve(Modules.SETTINGS);
  const [saved] = await settings.listLayoutConfigurations(
    { zone: page, user_id: null },
    { take: 1 },
  );

  if (!saved) {
    await settings.setSystemDefaultLayoutConfiguration(page, { widgets });
  }
}
