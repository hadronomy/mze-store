import { checkCarriers } from "~/carriers/check";

export default checkCarriers;

/** Before the shop opens, in its winter and in its summer. */
export const config = { name: "check-carriers", schedule: "10 6 * * *" };
