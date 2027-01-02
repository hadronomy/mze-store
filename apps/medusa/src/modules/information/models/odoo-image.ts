import { model } from "@medusajs/framework/utils";

/** The file that the shop keeps of an image in Odoo. Its ID is the checksum there. */
const OdooImage = model.define("odoo_image", {
  id: model.text().primaryKey(),
  url: model.text().unique(),
});

export default OdooImage;
