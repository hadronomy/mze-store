import { definePlugin } from "@oxlint/plugins";

import { preferTildeImportsRule } from "~/rules";

export default definePlugin({
  meta: { name: "hadronomy" },
  rules: {
    "prefer-tilde-imports": preferTildeImportsRule,
  },
});
