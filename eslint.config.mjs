import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["web/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // The API host sleeps, and only fetchAwake knows how to wait for it.
    files: ["web/src/**/*.{ts,tsx}"],
    ignores: ["web/src/lib/wake.ts", "web/src/**/*.test.{ts,tsx}", "web/src/test/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message: "Call the API through web/src/lib/api.ts, which waits for a sleeping host.",
        },
      ],
    },
  },
  {
    files: ["api/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
