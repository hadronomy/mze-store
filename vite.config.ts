import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { configDefaults, defineConfig } from "vite-plus";

// Generated or built output. Shared by lint, format, and test so the tools do not drift.
const ignorePatterns = [
  "node_modules/**",
  "**/node_modules/**",
  ".cache/**",
  "apps/storefront/dist/**",
  "apps/storefront/.vinxi/**",
  "apps/storefront/.tanstack/**",
  "apps/storefront/.output/**",
  "apps/storefront/src/routeTree.gen.ts",
  "apps/medusa/.medusa/**",
  "packages/*/dist/**",
  // Copies from another repository. They stay as their authors wrote them.
  "tooling/lint/anti-slop/{effect,rules,shared}/**",
  ".vite-hooks/_/**",
  "test-results/**",
  "playwright-report/**",
];

export default defineConfig({
  run: {
    tasks: {
      "staged-check": {
        command: "vp check --fix",
        cache: false,
      },
      // Resolves each application's sensitive values — including whatever a
      // developer put in their own .env.local — then fails the commit if any of
      // them appear in a staged file.
      //
      // Both flags are load-bearing. `--staged` reports paths from the git root,
      // so this runs there. The root schema declares no resolvable secret, so
      // `--path` supplies the application schemas as entry points instead.
      "staged-scan": {
        command: "varlock scan --staged --path apps/medusa/ --path apps/storefront/",
        cache: false,
      },
    },
  },
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    exclude: [
      ...configDefaults.exclude,
      ...ignorePatterns,
      "e2e/**",
      "apps/medusa/integration-tests/**",
    ],
    globalSetup: "./tooling/test/global-setup.ts",
    // Some tests start a real program. On a busy machine, 5 seconds are not enough.
    testTimeout: 30_000,
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns,
    // `mze check` runs the compiler for each package in its own phase.
    options: { typeCheck: false },
    jsPlugins: [
      "./tooling/lint/anti-slop/index.ts",
      "./tooling/lint/anti-slop/effect/index.ts",
      "./tooling/lint/faults.ts",
    ],
    rules: {
      "anti-slop/no-runtime-typeof": "error",
      "anti-slop/no-shape-in-symbol-names": "error",
      "anti-slop/no-unknown-parameters": "error",
      "quality/no-known-value-widening": "error",
      "quality/no-object-parameters": "error",
      "import/no-relative-parent-imports": "error",
      "unicorn/no-abusive-eslint-disable": "error",
      // A module that exports itself as a namespace, `export * as Plan from "./plan.ts"`,
      // is how `mze` names its operations. The compiler already finds a real cycle.
      "import/no-namespace": "off",
      "import/no-self-import": "off",
      // `interface Report extends Schema.Schema.Type<typeof Report> {}` gives the
      // compiler a short name to print instead of the complete type.
      "typescript/no-empty-object-type": ["error", { allowInterfaces: "with-single-extends" }],
    },
    overrides: [
      {
        files: [
          "tooling/mze/**/*.ts",
          "tooling/lint/refused.ts",
          "packages/{catalog,odoo-bridge}/src/**/*.ts",
          "apps/medusa/src/catalog/**/*.ts",
        ],
        // A test states the exact value that it expects, `_tag` included.
        excludeFiles: ["**/*.test.ts"],
        rules: {
          "anti-slop-effect/no-manual-effect-error-tag": "error",
          "anti-slop-effect/no-manual-tag-comparison": "error",
          "anti-slop-effect/no-manual-tagged-construction": "error",
          "anti-slop-effect/no-service-constructor-imports": "error",
          "anti-slop-effect/prefer-effect-match": "error",
          "faults/typed-help": "error",
        },
      },
      {
        // Effect names many functions `use`, and none of these files has React.
        files: ["apps/medusa/integration-tests/**", "tooling/**"],
        rules: { "react-hooks/rules-of-hooks": "off" },
      },
      {
        // The assertions of a test check the value itself. Medusa also types the
        // HTTP client of its test runner as `any`.
        files: ["**/*.{test,spec}.ts"],
        rules: {
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-return": "off",
          "typescript/no-unsafe-type-assertion": "off",
          "unicorn/consistent-function-scoping": "off",
        },
      },
      {
        // The shadcn command writes these files.
        files: ["packages/ui/src/components/**"],
        rules: { "typescript/no-unsafe-type-assertion": "off" },
      },
      {
        // Jest loads these two as CommonJS.
        files: ["apps/medusa/jest.config.js", "apps/medusa/integration-tests/setup.js"],
        rules: { "typescript/no-require-imports": "off" },
      },
      {
        // No alias reaches these files. A config is outside its package, Node runs
        // the scripts alone, `~` in the Medusa tests names `src`, and `~` in the
        // admin names `src/admin`.
        files: [
          "{packages,tooling}/*/vite.config.ts",
          "packages/*/scripts/**/*.ts",
          "apps/medusa/integration-tests/**/*.ts",
          "apps/medusa/src/admin/**",
        ],
        rules: { "import/no-relative-parent-imports": "off" },
      },
    ],
  },
  fmt: {
    ignorePatterns,
    singleQuote: false,
    semi: true,
    sortPackageJson: true,
  },
  staged: {
    "*.{js,ts,jsx,tsx,vue,svelte,json,jsonc,css,md}": "vp run staged-check",
    // Every staged file, whatever its type. A secret is as easy to paste into a
    // YAML workflow or a lock file as into TypeScript.
    "*": "vp run staged-scan",
  },
});
