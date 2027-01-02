import { Layer } from "effect";
import * as Correos from "./correos";
import * as CorreosExpress from "./correos-express";
import * as CttExpress from "./ctt-express";
import * as Gls from "./gls";
import * as Mrw from "./mrw";
import * as Seur from "./seur";

/** The code that talks to each company that the shop knows. */
export const layer = Layer.mergeAll(
  CorreosExpress.layer,
  Correos.layer,
  Seur.layer,
  Gls.layer,
  Mrw.layer,
  CttExpress.layer,
);
