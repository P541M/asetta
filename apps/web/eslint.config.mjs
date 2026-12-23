import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const FIRESTORE_MESSAGE =
  "Firestore reads and writes live in src/hooks/ (standards.md, Architecture & file layout).";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/{components,contexts,pages}/**/*.{ts,tsx}"],
    ignores: ["src/pages/api/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["firebase/firestore", "**/lib/firestore", "**/lib/firebaseUtils"],
              allowTypeImports: true,
              message: FIRESTORE_MESSAGE,
            },
          ],
        },
      ],
      // The rule above doesn't see import(). \u002F is a slash, which a selector's regex can't hold.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "ImportExpression[source.value=/^firebase\\u002Ffirestore|\\u002Flib\\u002F(firestore|firebaseUtils)$/]",
          message: FIRESTORE_MESSAGE,
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "node_modules/**", "next-env.d.ts"]),
]);

export default eslintConfig;
