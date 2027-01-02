import { Carriers, Correos, CorreosExpress, CttExpress, Gls, Mrw, Seur } from "@mze-store/carriers";

/** The Carriers that the shop can send with. The ones with a contract come first. */
export const Known = Carriers.make(CorreosExpress, Correos, Seur, Gls, Mrw, CttExpress);

export type CarrierId = typeof Known.Id.Type;

/** The name that the company writes on its vans. */
export const titleOf = (id: CarrierId): string =>
  Known.list.find((carrier) => carrier.id === id)?.title ?? id;

/** The name that the company uses for one of its services. */
export const serviceTitleOf = (id: CarrierId, code: string): string =>
  Known.list.find((carrier) => carrier.id === id)?.services.find((each) => each.code === code)
    ?.title ?? code;

/** Whether the company can forget a label that the shop asked for. */
export const canCancel = (id: CarrierId): boolean =>
  Known.list.find((carrier) => carrier.id === id)?.labels?.cancels ?? false;
