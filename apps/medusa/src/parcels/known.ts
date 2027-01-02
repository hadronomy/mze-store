import { Carriers, Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "@mze-store/carriers";

/** The Carriers that the shop can send with. The ones with a contract come first. */
export const Known = Carriers.make(CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress);

export type CarrierId = typeof Known.Id.Type;

/** The name that the company writes on its vans. */
export const titleOf = (id: CarrierId): string =>
  Known.list.find((carrier) => carrier.id === id)?.title ?? id;
