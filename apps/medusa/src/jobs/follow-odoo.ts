import { followOdoo } from "~/odoo/follow";
import { CHECK_SCHEDULE } from "~/odoo/schedule";

export default followOdoo;

export const config = { name: "follow-odoo", schedule: CHECK_SCHEDULE };
