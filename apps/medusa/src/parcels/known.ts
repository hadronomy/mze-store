import { Carriers, Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "@mze-store/carriers";

/** The Carriers that the shop can send with. The ones with a contract come first. */
export const Known = Carriers.make(CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress);

export type CarrierId = typeof Known.Id.Type;
