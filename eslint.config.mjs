// Lint rules: Expo's set for the phone app, the standard Next.js set for the rest.
import expo from "eslint-config-expo/flat.js";
import next from "eslint-config-next/core-web-vitals";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/.expo/**",
    "**/.netlify/**",
    "**/dist/**",
    "**/out/**",
    "**/public/**",
    "**/next-env.d.ts",
    "**/android/**",
    "**/ios/**",
    "graphify-out/**",
    "test-results/**",
  ]),
  { files: ["apps/mobile/**/*.{js,jsx,mjs,ts,tsx}"], extends: [expo] },
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    ignores: ["apps/mobile/**"],
    extends: [next],
    settings: { next: { rootDir: "apps/web" } },
  },
  {
    // Existing code breaks these newer React rules. Warnings until it is fixed.
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "react-hooks/globals": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]);
