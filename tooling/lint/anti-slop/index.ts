import { eslintCompatPlugin } from "vite-plus/lint/plugins";

import { noRuntimeTypeofRule } from "./rules/no-runtime-typeof.ts";
import { noForbiddenTermInSymbolNamesRule } from "./rules/no-shape-in-symbol-names.ts";
import { noUnknownParametersRule } from "./rules/no-unknown-parameters.ts";

/** The general anti-slop rules that the shared preset does not have. */
export default eslintCompatPlugin({
  meta: { name: "anti-slop" },
  rules: {
    "no-runtime-typeof": noRuntimeTypeofRule,
    "no-shape-in-symbol-names": noForbiddenTermInSymbolNamesRule,
    "no-unknown-parameters": noUnknownParametersRule,
  },
});
