import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vite-plus/test";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));

// Consumers skip library checks, so a type that the packer broke reaches them as `any`.
test("the packed types are complete", () => {
  const compile = () =>
    execFileSync(
      "tsc",
      [
        "--noEmit --ignoreConfig --strict --module nodenext --target es2024",
        "--lib es2024,dom,dom.iterable,dom.asynciterable,esnext.disposable",
        "--types node dist/index.d.mts dist/index.d.cts dist/roles.d.mts dist/roles.d.cts",
      ].flatMap((line) => line.split(" ")),
      { cwd: packageDirectory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );

  expect(compile).not.toThrow();
});
