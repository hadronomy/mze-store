import type { z } from "zod";
import { createProvinceCodeSchema } from "./index";
import type { ProvinceList } from "./index";

/** ISO 3166-1 alpha-2 in the application's canonical form. */
export const country = "es";

/**
 * Province-level ISO 3166-2 entries for Spain.
 *
 * Names are canonical Spanish reference names. User-facing localization is a
 * separate Storefront concern keyed by ProvinceCode.
 *
 * Source: ISO 3166 Online Browsing Platform. Reviewed 2026-08-11.
 */
export const provinces = [
  { code: "es-a", name: "Alicante" },
  { code: "es-ab", name: "Albacete" },
  { code: "es-al", name: "Almería" },
  { code: "es-av", name: "Ávila" },
  { code: "es-b", name: "Barcelona" },
  { code: "es-ba", name: "Badajoz" },
  { code: "es-bi", name: "Bizkaia" },
  { code: "es-bu", name: "Burgos" },
  { code: "es-c", name: "A Coruña" },
  { code: "es-ca", name: "Cádiz" },
  { code: "es-cc", name: "Cáceres" },
  { code: "es-ce", name: "Ceuta" },
  { code: "es-co", name: "Córdoba" },
  { code: "es-cr", name: "Ciudad Real" },
  { code: "es-cs", name: "Castellón" },
  { code: "es-cu", name: "Cuenca" },
  { code: "es-gc", name: "Las Palmas" },
  { code: "es-gi", name: "Girona" },
  { code: "es-gr", name: "Granada" },
  { code: "es-gu", name: "Guadalajara" },
  { code: "es-h", name: "Huelva" },
  { code: "es-hu", name: "Huesca" },
  { code: "es-j", name: "Jaén" },
  { code: "es-l", name: "Lleida" },
  { code: "es-le", name: "León" },
  { code: "es-lo", name: "La Rioja" },
  { code: "es-lu", name: "Lugo" },
  { code: "es-m", name: "Madrid" },
  { code: "es-ma", name: "Málaga" },
  { code: "es-ml", name: "Melilla" },
  { code: "es-mu", name: "Murcia" },
  { code: "es-na", name: "Navarra" },
  { code: "es-o", name: "Asturias" },
  { code: "es-or", name: "Ourense" },
  { code: "es-p", name: "Palencia" },
  { code: "es-pm", name: "Baleares" },
  { code: "es-po", name: "Pontevedra" },
  { code: "es-s", name: "Cantabria" },
  { code: "es-sa", name: "Salamanca" },
  { code: "es-se", name: "Sevilla" },
  { code: "es-sg", name: "Segovia" },
  { code: "es-so", name: "Soria" },
  { code: "es-ss", name: "Gipuzkoa" },
  { code: "es-t", name: "Tarragona" },
  { code: "es-te", name: "Teruel" },
  { code: "es-tf", name: "Santa Cruz de Tenerife" },
  { code: "es-to", name: "Toledo" },
  { code: "es-v", name: "Valencia" },
  { code: "es-va", name: "Valladolid" },
  { code: "es-vi", name: "Álava" },
  { code: "es-z", name: "Zaragoza" },
  { code: "es-za", name: "Zamora" },
] as const satisfies ProvinceList<typeof country>;

export const provinceCodeSchema = createProvinceCodeSchema(country, provinces);

export type Province = (typeof provinces)[number];
export type ProvinceCode = z.infer<typeof provinceCodeSchema>;

/**
 * The first two digits of a Spanish postal code, for every Province.
 *
 * They are the INE number of the Province. A few villages near a border get
 * their mail from the next Province and have its number. Such a Shopper must
 * give the Province of the postal code.
 */
const postalPrefixes = {
  "es-a": "03",
  "es-ab": "02",
  "es-al": "04",
  "es-av": "05",
  "es-b": "08",
  "es-ba": "06",
  "es-bi": "48",
  "es-bu": "09",
  "es-c": "15",
  "es-ca": "11",
  "es-cc": "10",
  "es-ce": "51",
  "es-co": "14",
  "es-cr": "13",
  "es-cs": "12",
  "es-cu": "16",
  "es-gc": "35",
  "es-gi": "17",
  "es-gr": "18",
  "es-gu": "19",
  "es-h": "21",
  "es-hu": "22",
  "es-j": "23",
  "es-l": "25",
  "es-le": "24",
  "es-lo": "26",
  "es-lu": "27",
  "es-m": "28",
  "es-ma": "29",
  "es-ml": "52",
  "es-mu": "30",
  "es-na": "31",
  "es-o": "33",
  "es-or": "32",
  "es-p": "34",
  "es-pm": "07",
  "es-po": "36",
  "es-s": "39",
  "es-sa": "37",
  "es-se": "41",
  "es-sg": "40",
  "es-so": "42",
  "es-ss": "20",
  "es-t": "43",
  "es-te": "44",
  "es-tf": "38",
  "es-to": "45",
  "es-v": "46",
  "es-va": "47",
  "es-vi": "01",
  "es-z": "50",
  "es-za": "49",
} as const satisfies Record<ProvinceCode, string>;

const byPostalPrefix = new Map(
  provinces.map((province) => [postalPrefixes[province.code] as string, province]),
);

/** The Province that a Spanish postal code is in, or `undefined` when it is not a postal code. */
export const provinceOfPostalCode = (postalCode: string): Province | undefined =>
  /^\d{5}$/u.test(postalCode) ? byPostalPrefix.get(postalCode.slice(0, 2)) : undefined;
