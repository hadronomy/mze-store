import { z } from "@medusajs/framework/zod";

/** The `about` of the email to send again. */
export const SendOrderEmailSchema = z.strictObject({ about: z.string() });
export type SendOrderEmail = z.infer<typeof SendOrderEmailSchema>;
