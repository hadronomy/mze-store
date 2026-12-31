import { emailColor, mark } from "@mze-store/design-tokens/email";
import { encode, QrCodeDataType } from "uqr";
import { ENV } from "~/environment";
import type { Drawing } from "./drawings";

/** A reader needs this much empty space around a code, in modules. */
const QUIET = 4;
/** The square in the middle that the flower takes. */
const HEART = 9;
/** CSS pixels for one module. A whole number keeps every edge sharp. */
const SCALE = 6;

/**
 * The address that a code holds. See `~/api/r/[code]`.
 *
 * A QR code needs fewer modules for text that has only capital letters and
 * digits. The host works the same in capitals, and `ful_` stays out because its
 * underscore is neither.
 */
export const handoverLink = (fulfillmentId: string) =>
  new URL(`/r/${fulfillmentId.replace(/^ful_/, "")}`, ENV.MEDUSA_URL).href.toUpperCase();

type Corners = readonly [
  topLeft: number,
  topRight: number,
  bottomRight: number,
  bottomLeft: number,
];

/** The radius where two sides meet: round when no dot touches either of them. */
const corner = (first: boolean, second: boolean) => (first || second ? 0 : 0.5);

/** A square with a radius for each corner. */
const square = (x: number, y: number, size: number, [a, b, c, d]: Corners) =>
  `M${x + a} ${y}H${x + size - b}a${b} ${b} 0 0 1 ${b} ${b}V${y + size - c}a${c} ${c} 0 0 1 ${-c} ${c}H${x + d}a${d} ${d} 0 0 1 ${-d} ${-d}V${y + a}a${a} ${a} 0 0 1 ${a} ${-a}Z`;

/** One of the three marks in the corners, as a leaf that points to the middle. */
const leaf = (x: number, y: number, isMirrored: boolean) =>
  [
    [0, 7, 2.8],
    [1, 5, 1.9],
    [2, 3, 1.3],
  ]
    .map(([inset = 0, size = 0, radius = 0]) =>
      square(
        x + inset,
        y + inset,
        size,
        isMirrored ? [radius, 0, radius, 0] : [0, radius, 0, radius],
      ),
    )
    .join("");

/**
 * Draws a link as a QR code in the style of the mandala.
 *
 * The dots join like stems, and the flower covers 81 of them. Level Q repairs a
 * quarter of a code, and the flower takes less than a tenth.
 */
export function drawCode(link: string): Drawing {
  const { data, types, size } = encode(link, { ecc: "Q", border: 0 });
  const heart = (size - HEART) / 2;
  const isInHeart = (at: number) => at >= heart && at < heart + HEART;
  const isDot = (x: number, y: number) =>
    data[y]?.[x] === true &&
    types[y]?.[x] !== QrCodeDataType.Position &&
    !(isInHeart(x) && isInHeart(y));

  const dots = data.flatMap((row, y) =>
    row.flatMap((_, x) => {
      if (!isDot(x, y)) {
        return [];
      }
      const above = isDot(x, y - 1);
      const right = isDot(x + 1, y);
      const below = isDot(x, y + 1);
      const left = isDot(x - 1, y);

      return [
        square(x, y, 1, [
          corner(above, left),
          corner(above, right),
          corner(below, right),
          corner(below, left),
        ]),
      ];
    }),
  );
  const width = size + QUIET * 2;
  const flower = mark.replace(
    "<svg ",
    `<svg x="${heart + 0.4}" y="${heart + 0.2}" width="${HEART - 0.8}" height="${HEART - 0.8}" `,
  );

  return {
    name: "code",
    // The ground is part of the picture, so a dark mail client cannot invert it.
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-QUIET} ${-QUIET} ${width} ${width}">
      <rect x="${-QUIET}" y="${-QUIET}" width="${width}" height="${width}" fill="${emailColor.paper}"/>
      <path fill="${emailColor.leafDeep}" d="${dots.join("")}"/>
      <path fill="${emailColor.leafDeep}" fill-rule="evenodd" d="${leaf(0, 0, false)}${leaf(size - 7, 0, true)}${leaf(0, size - 7, true)}"/>
      ${flower}
    </svg>`,
    width: width * SCALE,
    height: width * SCALE,
  };
}

/** The code that a Shopper shows in the shop for one parcel. */
export const pickupCode = (fulfillmentId: string) => drawCode(handoverLink(fulfillmentId));
