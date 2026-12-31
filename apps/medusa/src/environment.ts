import { ENV as RESOLVED } from "varlock/init-server";
// oxlint-disable-next-line import/no-relative-parent-imports -- Varlock writes this file beside the schema.
import type { CoercedEnvSchema } from "../env";

// The value comes from `varlock/init-server`, which is CommonJS, and the type
// comes from the generated module, which is not. Jest refuses to `require()`
// any package marked `"type": "module"`, so importing the generated module for
// its value would break every integration test — Node bridges that with
// `require(esm)` and jest's own module system does not. `import type` erases,
// so this file never loads the ESM half. See ADR-0012.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Varlock validated the values against the schema that generates this type.
export const ENV = RESOLVED as Readonly<CoercedEnvSchema>;
