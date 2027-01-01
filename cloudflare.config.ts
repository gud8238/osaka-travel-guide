import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.js" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "osaka-travel-guide",
    entrypoint,
    compatibilityDate: "2027-01-01",
    observability: {
      enabled: true,
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
