// Via @medusajs/framework rather than @medusajs/utils: bun links only declared
// dependencies, and utils reaches this app as a transitive one.
const { loadEnv } = require("@medusajs/framework/utils");

// `.env.test` is committed rather than generated: it carries the compose
// addresses the runner needs, REDIS_URL among them. See the file for why.
loadEnv("test", process.cwd());

const compile = (/** @type {{ tsx?: boolean }} */ { tsx = false } = {}) => [
  "@swc/jest",
  {
    jsc: {
      parser: { syntax: "typescript", decorators: true, tsx },
      // The templates of the emails are JSX.
      transform: { react: { runtime: "automatic" } },
      // Stated rather than inferred. @swc/jest otherwise derives the target
      // from the host node version, which lands on one the pinned @swc/core
      // does not recognise. ES2022 is what tsconfig.medusa.json compiles to.
      target: "es2022",
    },
    // The suite stays CommonJS, but ESM-only test dependencies need Node's
    // import loader. Preserve import() instead of rewriting it to require().
    module: { ignoreDynamic: true },
  },
];

module.exports = {
  transform: {
    "^.+\\.[jt]s$": compile(),
    "^.+\\.tsx$": compile({ tsx: true }),
  },
  preset: "@medusajs/test-utils",
  moduleFileExtensions: ["js", "ts", "tsx", "json"],
  moduleNameMapper: {
    "^~/(.*)$": "<rootDir>/src/$1",
    // The clock starts nothing in the middle of a test. A test calls what the job calls.
    "/src/jobs/follow-(odoo|orders|stock)": "<rootDir>/integration-tests/utils/no-job.ts",
  },
  modulePathIgnorePatterns: ["dist/", "<rootDir>/.medusa/"],
  setupFiles: ["./integration-tests/setup.js"],
  // One file at a time, because each one needs the whole backend. Jest never gives back the modules of
  // a file that ended, so a worker above this limit makes place for a new one.
  maxWorkers: 1,
  workerIdleMemoryLimit: "1.5GB",
  testMatch: ["**/integration-tests/**/*.spec.[jt]s"],
};
