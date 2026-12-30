import { Program } from "./program.ts";

export const compose = Program.within`docker compose`;

export const build = compose.run`build`;

export const up = compose.run`up -d --build --wait --wait-timeout 180`;

export const logs = compose.run`logs -f`;

export const down = (options: { readonly deleteVolumes: boolean }) =>
  compose.run`down ${options.deleteVolumes ? ["--volumes"] : []}`;

export * as Docker from "./docker.ts";
