import { defineConfig } from "vite-plus";
import { packageBuildTask, packageTypecheckTask } from "../../tooling/vite/package-tasks";

const entries = {
  index: "src/index.ts",
  // A browser loads these alone: the admin panel reads what an Operator types, and
  // shows what a role does, before anybody saves it.
  content: "src/content.ts",
  roles: "src/roles.ts",
  snippet: "src/snippet.ts",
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
