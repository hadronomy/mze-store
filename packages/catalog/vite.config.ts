import { defineConfig } from "vite-plus";
import { packageBuildTask, packageTypecheckTask } from "../../tooling/vite/package-tasks";

const entries = {
  index: "src/index.ts",
  // The admin panel shows what a role does before anybody saves it, so a browser loads this one alone.
  roles: "src/roles.ts",
};

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  pack: {
    entry: entries,
    dts: true,
    format: {
      esm: {},
      cjs: { entry: entries },
    },
  },
  run: {
    tasks: {
      build: packageBuildTask("vp pack", ["packages/odoo-bridge"]),
      "check-types": packageTypecheckTask(["packages/odoo-bridge"]),
    },
  },
});
