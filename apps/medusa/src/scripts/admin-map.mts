/**
 * Writes `src/access/admin.gen.ts`: every address of the admin API, of Medusa, of
 * its plugins and of this shop. The list of Abilities gives each one an owner, so a
 * new address stops the build until somebody decides who may use it.
 *
 * It runs in the folder of the app. With `--check` it writes nothing, and fails when the file is old.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const MAP = "src/access/admin.gen.ts";
// A method that the Abilities do not know must arrive in the map, where the compiler refuses it.
const METHODS = ["GET", "POST", "DELETE", "PUT", "PATCH"];

const MEDUSA = "node_modules/@medusajs";

/** Medusa makes an address of every `route` file below these folders. The plugins keep theirs in `.medusa`. */
const folders = [
  "src/api/admin",
  ...readdirSync(MEDUSA).flatMap((name) => [
    join(MEDUSA, name, "dist/api/admin"),
    join(MEDUSA, name, ".medusa/server/src/api/admin"),
  ]),
].filter((folder) => existsSync(folder));

const addressesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => /(?:^|\/)route\.(?:js|ts)$/u.test(file))
    .flatMap((file) => {
      const source = readFileSync(join(folder, file), "utf8");
      const path = relative(".", dirname(file)).replaceAll(/\[([\w-]+)\]/gu, ":$1");
      return METHODS.flatMap((method) =>
        new RegExp(
          `export (?:async )?(?:function|const) ${method}\\b|exports\\.${method} =`,
          "u",
        ).test(source)
          ? [{ method, path }]
          : [],
      );
    });

const byGroup = Map.groupBy(
  [...new Map(folders.flatMap(addressesIn).map((one) => [`${one.path} ${one.method}`, one]))]
    .toSorted(([one], [other]) => (one < other ? -1 : 1))
    .map(([, address]) => address),
  ({ path }) => path.split("/", 1).join(""),
);

const camel = (words: string) =>
  words.replaceAll(/-(\w)/gu, (_, letter: string) => letter.toUpperCase());

const map = [
  "// `vp run --filter medusa map` writes this file. Who may use an address is in `shop.ts`.",
  'import { Route } from "@mze-store/access";',
  ...[...byGroup].map(([name, addresses]) =>
    [
      `export const ${camel(name)} = Route.group("/admin/${name}", [`,
      ...addresses.map(
        ({ method, path }) => `  ${JSON.stringify(`${method} /${path.slice(name.length + 1)}`)},`,
      ),
      "]);",
    ].join("\n"),
  ),
].join("\n\n");

const before = existsSync(MAP) ? readFileSync(MAP, "utf8") : "";
const isOld = before !== `${map}\n`;

if (isOld && process.argv.includes("--check")) {
  console.error(`${MAP} is old. Run \`vp run --filter medusa map\`, and read what changed.`);
  process.exitCode = 1;
} else if (isOld) {
  writeFileSync(MAP, `${map}\n`);
}
