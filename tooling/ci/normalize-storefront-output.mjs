import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const outputDirectory = process.argv[2];
const sourceDateEpoch = process.argv[3];

if (!outputDirectory || !sourceDateEpoch || !/^[0-9]+$/u.test(sourceDateEpoch)) {
  throw new Error("Pass the Storefront output directory and a Unix SOURCE_DATE_EPOCH.");
}

const epochSeconds = Number(sourceDateEpoch);
const buildDate = new Date(epochSeconds * 1_000);

if (!Number.isSafeInteger(epochSeconds) || Number.isNaN(buildDate.getTime())) {
  throw new Error("SOURCE_DATE_EPOCH must be a safe Unix timestamp.");
}

const normalizedDate = buildDate.toISOString();
const buildInfoPath = resolve(outputDirectory, "nitro.json");
const buildInfo = JSON.parse(await readFile(buildInfoPath, "utf8"));

if (!buildInfo.serverEntry) {
  throw new Error("The Nitro build information does not name a server entry.");
}

const serverEntryPath = resolve(outputDirectory, buildInfo.serverEntry);
const serverSource = await readFile(serverEntryPath, "utf8");
// Nitro emits a JSON object in this declaration. Rolldown can change the surrounding comments.
const declaration = /^var public_assets_data_default = (\{[\s\S]*?^\});$/mu.exec(serverSource);
if (!declaration) {
  throw new Error("The Nitro server entry does not contain public asset metadata.");
}

const assets = JSON.parse(declaration[1]);
const normalizedAssets = Object.fromEntries(
  Object.entries(assets)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([assetPath, metadata]) => [assetPath, { ...metadata, mtime: normalizedDate }]),
);
const normalizedServerSource = serverSource.replace(
  declaration[0],
  () => `var public_assets_data_default = ${JSON.stringify(normalizedAssets, null, "\t")};`,
);

await Promise.all([
  writeFile(buildInfoPath, `${JSON.stringify({ ...buildInfo, date: normalizedDate }, null, 2)}\n`),
  writeFile(serverEntryPath, normalizedServerSource),
]);
