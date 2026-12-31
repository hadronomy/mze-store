import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

/**
 * Gives each new Order six random digits instead of the next number in a row.
 *
 * Medusa takes `display_id` from the default of its column, so the database is the
 * one place that reaches every Order: from a Cart, from a draft, or from a script.
 * See ADR-0039.
 */
export default async function drawOrderNumbers({ container }: { container: MedusaContainer }) {
  await container.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(`
    CREATE OR REPLACE FUNCTION new_order_number() RETURNS integer LANGUAGE plpgsql VOLATILE AS $$
    DECLARE
      candidate integer;
    BEGIN
      LOOP
        candidate := 100000 + floor(random() * 900000);
        EXIT WHEN NOT EXISTS (SELECT FROM "order" WHERE display_id = candidate);
      END LOOP;
      RETURN candidate;
    END $$;

    ALTER TABLE "order" ALTER COLUMN display_id SET DEFAULT new_order_number();
  `);
}
