import { readFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";
import { defineConfig } from "vite-plus";
import { packageBuildTask, packageTypecheckTask } from "../../tooling/vite/package-tasks";

/**
 * Gives `drawing.svg?png=480` as a PNG of that width, in base64.
 *
 * Mail clients show no SVG. The Storefront sends letters too, and with the picture
 * made here it needs no renderer in its image.
 */
const pictures = {
  name: "svg-to-png",
  load: {
    filter: { id: /\.svg\?png=\d+$/ },
    async handler(id: string) {
      const [file, width] = id.split("?png=");
      const svg = await readFile(file, "utf8");
      const png = new Resvg(svg, {
        fitTo: { mode: "width", value: Number(width) },
        font: { loadSystemFonts: false },
      })
        .render()
        .asPng();

      return { code: `export default "${png.toString("base64")}";`, moduleType: "js" as const };
    },
  },
};

const entries = {
  index: "src/index.ts",
  email: "src/email.ts",
  invoice: "src/invoice.ts",
};

/** Source maps embed the token modules, so they are a development aid only. */
const sourceMapFlag = process.env.NODE_ENV === "production" ? "" : " --source-map";

// The emitter reads src/ directly, so packing and generating the stylesheet
// have no order between them. They stay one task all the same: both write into
// dist/, and as separate tasks the cached output of whichever ran first is
// restored over the other's files. Splitting them would need disjoint output
// directories, which is a bigger change than the caching is worth.

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  pack: {
    entry: entries,
    dts: true,
    // A drawing travels inside the bundle, because an image of the backend has no files of ours.
    loader: { ".svg": "text" },
    plugins: [pictures],
    format: {
      esm: {},
      cjs: { entry: entries },
    },
  },
  run: {
    tasks: {
      // Resolved here, so the flag is baked into the command the task runner
      // caches on. A production build and a development build are therefore
      // different cache entries and cannot replay into one another.
      build: packageBuildTask(`vp pack && node ./scripts/emit-theme-css.ts${sourceMapFlag}`),
      "check-types": packageTypecheckTask(),
    },
  },
});
