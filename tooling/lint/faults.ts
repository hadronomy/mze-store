import { definePlugin, defineRule } from "vite-plus/lint/plugins";

/**
 * An error with a `help` that no report can see. The compiler accepts it, because
 * a class can have any getter.
 */
export default definePlugin({
  meta: { name: "faults" },
  rules: {
    "typed-help": defineRule({
      create: ({ report }) => ({
        MethodDefinition: (node) => {
          if (
            node.kind === "get" &&
            !node.computed &&
            node.key.type === "Identifier" &&
            node.key.name === "help"
          ) {
            report({
              node,
              message: "Use the key: `override get [help]()`, with `help` from `./problem.ts`.",
            });
          }
        },
      }),
    }),
  },
});
