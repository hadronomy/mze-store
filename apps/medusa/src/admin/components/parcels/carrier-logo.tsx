import { clx, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { titleOf } from "../../../parcels/known";
import type { CarrierId } from "../../../parcels/known";
import correos from "./logos/correos.svg";
import correosDark from "./logos/correos-dark.svg";
import correosExpress from "./logos/correos-express.svg";
import cttExpress from "./logos/ctt-express.svg";
import cttExpressDark from "./logos/ctt-express-dark.svg";
import gls from "./logos/gls.svg";
import glsDark from "./logos/gls-dark.svg";
import mrw from "./logos/mrw.png";
import seur from "./logos/seur.svg";
import seurDark from "./logos/seur-dark.svg";

interface Logo {
  readonly light: string;
  /** Only when the ink of the logo is too dark for a dark page. */
  readonly dark?: string;
  /** In pixels. They look equally large at different heights. */
  readonly height: number;
  /** A logo without letters gets the name beside it. */
  readonly isSymbol?: true;
}

const LOGOS: Readonly<Record<CarrierId, Logo>> = {
  "correos-express": { light: correosExpress, height: 20, isSymbol: true },
  correos: { light: correos, dark: correosDark, height: 22, isSymbol: true },
  seur: { light: seur, dark: seurDark, height: 11 },
  gls: { light: gls, dark: glsDark, height: 18 },
  mrw: { light: mrw, height: 14 },
  "ctt-express": { light: cttExpress, dark: cttExpressDark, height: 16 },
};

/** Who brings a Parcel, in the way that the company writes its own name. */
export const CarrierLogo = ({
  carrier,
  isAlone = false,
}: {
  carrier: CarrierId;
  /** The name is near already, so a symbol does not repeat it. */
  isAlone?: boolean;
}): ReactNode => {
  const { light, dark, height, isSymbol = false } = LOGOS[carrier];
  const title = titleOf(carrier);
  const hasName = isSymbol && !isAlone;
  const alt = hasName ? "" : title;

  return (
    <span className="inline-flex items-center gap-x-2 whitespace-nowrap">
      <img
        src={light}
        alt={alt}
        className={clx("block w-auto max-w-none", dark && "dark:hidden")}
        style={{ height }}
      />
      {dark && (
        <img
          src={dark}
          alt={alt}
          className="hidden w-auto max-w-none dark:block"
          style={{ height }}
        />
      )}
      {hasName && (
        <Text as="span" size="small" leading="compact" weight="plus">
          {title}
        </Text>
      )}
    </span>
  );
};
