import { Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { databaseOf } from "~/erasure/database";
import { place } from "~/erasure/place";

const Holders = z.object({
  rows: z.array(z.object({ id: z.string(), email: z.string().nullable() })),
});

const THEIRS = `id in (
  select account_holder_id from customer_account_holder where customer_id = any(:customers)
)`;

/** Stripe can know a person by name, to show their cards again. It keeps the payments under its own law. */
export const payers = place("payers", {
  find: async (container, { customers }) =>
    Holders.parse(
      await databaseOf(container).raw(
        `select id, email from account_holder where ${THEIRS} and deleted_at is null`,
        { customers },
      ),
    ).rows.map(({ email }) => ({ email })),
  tell: ({ email }) => [["Correo electrónico", email]],
  empty: async (container, { customers }) => {
    const sql = databaseOf(container);
    const { rows } = Holders.parse(
      await sql.raw(`select id, email from account_holder where ${THEIRS}`, { customers }),
    );
    for (const { id } of rows) {
      const row = await sql<{ readonly id: string }>("account_holder").where({ id });
      try {
        await container.resolve(Modules.PAYMENT).deleteAccountHolder(id);
      } catch (error) {
        // Medusa deletes its row before it asks Stripe, and without the row nobody asks again.
        await sql("account_holder").insert(row).onConflict("id").ignore();
        throw error;
      }
    }
    await sql.raw("delete from customer_account_holder where customer_id = any(:customers)", {
      customers,
    });
  },
});
