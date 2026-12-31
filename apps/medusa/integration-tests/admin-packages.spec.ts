import { realpathSync } from "node:fs";
import { join } from "node:path";

const DASHBOARD = realpathSync(join(__dirname, "../node_modules/@medusajs/dashboard"));

/**
 * The dashboard gives its query client and its router to our pages through React
 * context. A second copy of either package has a context of its own, which is
 * empty, and every page then fails when it opens.
 */
describe("the admin pages", () => {
  it.each(["@tanstack/react-query", "react-router-dom", "@medusajs/ui"])(
    "share one copy of %s with the dashboard",
    (name) => {
      expect(realpathSync(require.resolve(name))).toBe(
        realpathSync(require.resolve(name, { paths: [DASHBOARD] })),
      );
    },
  );
});
