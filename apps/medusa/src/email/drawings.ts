import { bloom, emailColor, mark } from "@mze-store/design-tokens/email";
import { Resvg } from "@resvg/resvg-js";

/** A picture that travels inside an email. Its name is the `cid` that an `<img>` asks for. */
export interface Drawing {
  readonly name: string;
  readonly svg: string;
  /** In CSS pixels. */
  readonly width: number;
  readonly height: number;
}

const { leaf } = emailColor;
/** A step that did not happen yet. Between `leaf` and `line`, so it recedes and stays visible. */
const later = "#A9BBA8";

const hiding = (svg: string, part: string) =>
  svg.replace("</svg>", `<style>${part}{display:none}</style></svg>`);

const icon = (name: string, viewBox: string, body: string): Drawing => ({
  name,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`,
  width: 30,
  height: 30,
});

const LEAF = "M4.5 23.5C3.5 11.5 10.5 4.2 23.5 4.5C24.3 17 17 24.4 4.5 23.5Z";
const VEINS = "M8.6 19.4L18.4 9.6M12.4 15.6L12.2 11.6M12.4 15.6L16.6 15.8";
const leafIn = (name: string, fill: string, veins: string, edge: string) =>
  icon(
    name,
    "0 0 28 28",
    `<path fill="${fill}" stroke="${edge}" stroke-width="1.8" stroke-linejoin="round" d="${LEAF}"/>
     <path fill="none" stroke="${veins}" stroke-width="1.6" stroke-linecap="round" d="${VEINS}"/>`,
  );

const FLOWER = { width: 480, height: 290 } as const;

export const drawings = {
  /** The shop has the Order: the centre of the flower is full. */
  bud: { name: "bud", svg: hiding(bloom, "#leaves"), ...FLOWER },
  /** The Order is on its way, or it waits in the shop: the leaves are full too. */
  bloom: { name: "bloom", svg: bloom, ...FLOWER },
  drop: icon(
    "drop",
    "0 0 28 28",
    `<path fill="${leaf}" d="M14 2.6C14 2.6 5.3 11.8 5.3 17.6a8.7 8.7 0 0 0 17.4 0C22.7 11.8 14 2.6 14 2.6Z"/>`,
  ),
  leaf: leafIn("leaf", leaf, emailColor.paper, leaf),
  leafLater: leafIn("leaf-later", "none", later, later),
  flowerLater: {
    name: "flower-later",
    svg: mark.replace(
      /fill="[^"]*"/,
      `fill="none" stroke="${later}" stroke-width="5.6" stroke-linejoin="round"`,
    ),
    width: 30,
    height: 30,
  },
} as const satisfies Record<string, Drawing>;

/** Mail clients show no SVG. Twice the pixels keeps a line sharp on a phone. */
const pngOf = ({ svg, width }: Drawing) =>
  new Resvg(svg, { fitTo: { mode: "width", value: width * 2 }, font: { loadSystemFonts: false } })
    .render()
    .asPng()
    .toString("base64");

/**
 * The drawings as attachments. A linked picture stays hidden in many mail clients
 * until the reader agrees, and an attached one does not.
 */
export const attached = (used: ReadonlyArray<Drawing>) =>
  used.map((drawing) => ({
    id: drawing.name,
    filename: `${drawing.name}.png`,
    content: pngOf(drawing),
    content_type: "image/png",
    disposition: "inline",
  }));
