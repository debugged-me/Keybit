import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/**", "keybit.zip", "**/dist/**"] },
  js.configs.recommended,
  {
    files: ["src/**/*.js", "peek/src/**/*.js"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.browser, ...globals.webextensions } },
    // Clearing a variable that held a password ("password = ''") is deliberate: it drops the reference early.
    rules: { "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }], "no-empty": ["error", { allowEmptyCatch: true }], "no-useless-assignment": "off" }
  },
  {
    // Content scripts and the theme boot script are classic scripts, not modules.
    files: ["src/content/**/*.js", "src/peek/**/*.js", "src/ui/theme.js", "peek/src/**/*.js"],
    languageOptions: { sourceType: "script" }
  },
  {
    // Browser-injected diagnostic pages in tests are classic scripts.
    files: ["tests/**/*.js"],
    languageOptions: { ecmaVersion: 2024, sourceType: "script", globals: { ...globals.browser } },
    rules: { "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }] }
  },
  {
    files: ["eslint.config.js", "scripts/**/*.mjs", "peek/scripts/**/*.mjs", "tests/**/*.mjs"],
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.node, ...globals.browser, chrome: "readonly" } },
    rules: { "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }] }
  }
];
