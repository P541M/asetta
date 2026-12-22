import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const FIRESTORE_MESSAGE =
  "Firestore reads and writes live in src/hooks/ (standards.md, Architecture & file layout).";

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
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
];

export default eslintConfig;
