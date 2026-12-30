import { Context, Effect, Layer, Path } from "effect";

/** The applications that start a process, and so own a complete environment contract. */
export const applications = ["medusa", "storefront"] as const;
export type Application = (typeof applications)[number];

/** Where a program can start, relative to the root of the checkout. */
export type Directory = "." | `apps/${Application}`;

export interface Interface {
  readonly root: string;
  readonly resolve: (...segments: ReadonlyArray<string>) => string;
}

/** The checkout that contains this source file, whatever directory the caller stands in. */
export class Service extends Context.Service<Service, Interface>()("mze/Repository") {}

export const at = (root: string) =>
  Layer.effect(
    Service,
    Effect.map(Path.Path, (path) =>
      Service.of({ resolve: (...segments) => path.resolve(root, ...segments), root }),
    ),
  );

export const layer = Layer.unwrap(
  Effect.map(Path.Path, (path) => at(path.resolve(import.meta.dirname, "../../.."))),
);

export * as Repository from "./repository.ts";
