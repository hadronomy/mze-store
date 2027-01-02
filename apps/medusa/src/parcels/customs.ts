/** Parts of Spain with taxes of their own. A Parcel that leaves one meets a customs office. */
const AREAS = new Map([
  ["35", "Canarias"],
  ["38", "Canarias"],
  ["51", "Ceuta"],
  ["52", "Melilla"],
]);

const areaOf = (postalCode: string) => AREAS.get(postalCode.slice(0, 2));

/** Whether a Parcel between two postal codes needs customs papers. The shop cannot make them yet. */
export const needsPapers = (from: string, to: string): boolean => areaOf(from) !== areaOf(to);
