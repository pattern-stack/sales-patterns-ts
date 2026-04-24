import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import designSystem from "./eslint-plugin-design-system.js";

export default tseslint.config(
  {
    ignores: ["dist", "src/generated/**", "node_modules", "bun.lock"],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
      "design-system": designSystem,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      // Dealbrain design-system — all at error per parent spec §3 non-negotiable.
      "design-system/no-hardcoded-colors": "error",
      "design-system/no-hardcoded-spacing": "error",
      "design-system/no-hardcoded-radius": "error",
      "design-system/no-hardcoded-shadows": "error",
      "design-system/require-status-classes": "error",
      "design-system/require-category-classes": "error",
      "design-system/prefer-cn-utility": "error",
      // Strict TS — no any, no unused vars.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
