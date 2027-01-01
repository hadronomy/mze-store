import { z } from "@medusajs/framework/zod";
import { Roles } from "@mze-store/catalog";

/** The roles of each attribute, by its Odoo ID. An attribute that is absent is a choice. */
export const SaveAttributeRolesSchema = z.strictObject({
  decisions: z
    .array(
      z.strictObject({
        odoo_key: z.uuid(),
        roles: z.record(
          z.string(),
          z.strictObject({
            role: z.enum(Roles.Role.literals),
            look: z.enum(Roles.Look.literals).optional(),
          }),
        ),
      }),
    )
    .min(1),
});
export type SaveAttributeRoles = z.infer<typeof SaveAttributeRolesSchema>;
