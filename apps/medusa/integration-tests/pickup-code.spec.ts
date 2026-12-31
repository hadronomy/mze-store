import { Resvg } from "@resvg/resvg-js";
import { drawCode, handoverLink } from "~/email/pickup-code";

/** Reads a drawing as a camera does, from its pixels. */
const scan = async (link: string) => {
  const { default: decodeQR } = await import("qr/decode.js");
  const { svg, width } = drawCode(link);
  const picture = new Resvg(svg, {
    fitTo: { mode: "width", value: width * 2 },
    font: { loadSystemFonts: false },
  }).render();

  return decodeQR({ width: picture.width, height: picture.height, data: picture.pixels });
};

describe("the code of a pickup", () => {
  it("holds a short address in capitals", () => {
    expect(handoverLink("ful_01KXWZ8Q4N3T7Y5R2M6P9V1B0C")).toMatch(
      /^HTTPS:\/\/[^/]+\/R\/01KXWZ8Q4N3T7Y5R2M6P9V1B0C$/,
    );
  });

  // The flower hides some dots, and a longer address gives a larger code.
  it.each(["A.ES", "ADMIN.EXAMPLE.ES", "ADMIN.A-MUCH-LONGER-NAME-FOR-A-SHOP.EXAMPLE.COM"])(
    "can be read with its flower, for %s",
    async (host) => {
      const links = Array.from(
        { length: 12 },
        (_, index) => `HTTPS://${host}/R/01KXWZ8Q4N3T7Y5R2M6P9V${String(index).padStart(4, "0")}`,
      );

      expect(await Promise.all(links.map(scan))).toEqual(links);
    },
  );
});
