import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));

const runNode = (moduleType: "module" | "commonjs", source: string): string | false =>
  JSON.parse(
    execFileSync(process.execPath, [`--input-type=${moduleType}`, "--eval", source], {
      cwd: packageDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );

const load = {
  module: (name: string) => `await import("${name}")`,
  commonjs: (name: string) => `require("${name}")`,
};

// Medusa is CommonJS and the other packages are ESM. Both must meet the same Effect.
test.each(["module", "commonjs"] as const)("the packed %s output runs", (moduleType) => {
  const tag = runNode(
    moduleType,
    `
      const { OdooBridge } = ${load[moduleType]("@mze-store/odoo-bridge")};
      const { Effect, Redacted, Result } = ${load[moduleType]("effect")};
      const { FetchHttpClient } = ${load[moduleType]("effect/http")};
      const made = Effect.runSync(
        OdooBridge.make({
          apiKey: Redacted.make(""),
          baseUrl: "https://odoo.eden.mizonaecologica.es",
          database: "odoo",
        }).pipe(Effect.provide(FetchHttpClient.layer), Effect.result),
      );
      process.stdout.write(JSON.stringify(Result.isFailure(made) && made.failure._tag));
    `,
  );

  expect(tag).toBe("InvalidApiKey");
});
