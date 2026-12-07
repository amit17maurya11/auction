import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // New React-Compiler-oriented checks that arrived with Next 16. They flag
    // patterns that are harmless in this codebase (helper components declared
    // inside server pages, Date.now() in server components, resetting UI
    // state in effects). Kept visible as warnings to clean up over time.
    rules: {
      "react-hooks/static-components": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  globalIgnores(["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
