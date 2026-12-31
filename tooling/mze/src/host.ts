import { Context, Effect, Runtime, Schema } from "effect";

/** The computer that runs `mze`. A test gives its own. */
export const Host = Context.Reference<{ readonly node: string; readonly platform: string }>(
  "mze/Host",
  { defaultValue: () => ({ node: process.versions.node, platform: process.platform }) },
);

const supported: ReadonlySet<string> = new Set(["darwin", "linux"]);

export class PlatformUnsupported extends Schema.TaggedError<
  PlatformUnsupported,
  { readonly brand: unique symbol }
>()("PlatformUnsupported", { platform: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;
  override get message() {
    return `mze supports macOS and Linux, not ${this.platform}`;
  }
}

/** The name of the platform, if `mze` supports it. */
export const checkPlatform = Effect.flatMap(Host, ({ platform }) =>
  supported.has(platform)
    ? Effect.succeed(platform)
    : Effect.fail(new PlatformUnsupported({ platform })),
);
