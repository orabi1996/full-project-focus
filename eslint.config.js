import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      "coverage",
      "playwright-report",
      "test-results",
      "src/integrations/supabase/previewAuthStorage.ts",
      "src/integrations/supabase/types.ts",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // Keep the existing Hooks contract blocking. New compiler diagnostics stay
      // visible as warnings while the existing screens are migrated separately.
      ...Object.fromEntries(
        Object.entries(reactHooks.configs.recommended.rules).map(([name, level]) => [
          name,
          ["react-hooks/rules-of-hooks", "react-hooks/exhaustive-deps"].includes(name)
            ? level
            : "warn",
        ]),
      ),
      // ESLint 10 adds these checks to recommended; retain them visibly without
      // mixing unrelated legacy business-logic refactors into the library upgrade.
      "no-useless-assignment": "warn",
      "preserve-caught-error": "warn",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  eslintPluginPrettier,
  {
    // Formatting is enforced separately with Prettier; lint focuses on code defects.
    rules: { "prettier/prettier": "off" },
  },
);
