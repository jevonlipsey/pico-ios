import js from "@eslint/js";
import vue from "eslint-plugin-vue";
import globals from "globals";

export default [
  { ignores: ["dist/", "ios/", "android/", "public/engine/pico8.js", "pico8_assets/", "node_modules/", ".claude/"] },
  js.configs.recommended,
  ...vue.configs["flat/essential"],
  {
    languageOptions: { globals: { ...globals.browser, __APP_VERSION__: "readonly" } },
    rules: {
      "no-unused-vars": ["error", { caughtErrors: "none", ignoreRestSiblings: true }],
      "vue/multi-word-component-names": "off",
    },
  },
  {
    files: ["*.config.js", "tests/**"],
    languageOptions: { globals: { ...globals.node, lab: "readonly" } },
  },
  {
    // plain script that shares globals with pico8.js
    files: ["public/engine/frame.js"],
    languageOptions: {
      sourceType: "script",
      globals: { FS: "readonly", SDL: "readonly", Browser: "readonly", HEAPU8: "readonly", HEAP32: "readonly", DYNAMICTOP_PTR: "readonly" },
    },
    rules: { "no-unused-vars": "off", "no-empty": "off" },
  },
];
