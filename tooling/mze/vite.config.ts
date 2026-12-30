import { defineConfig } from "vite-plus";
import { packageTypecheckTask } from "../vite/package-tasks";

export default defineConfig({
  run: {
    tasks: {
      "check-types": { ...packageTypecheckTask(), command: "effect-tsgo tsc --noEmit" },
    },
  },
});
