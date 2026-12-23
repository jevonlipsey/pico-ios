import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { version } from "./package.json";

export default defineConfig({
  base: "./",
  plugins: [vue()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    // iOS 15 and up, what Capacitor 8 supports
    target: ["es2021", "safari15"],
  },
  server: {
    // the BBS does not allow other origins. the app uses native requests instead
    proxy: {
      "/bbs": { target: "https://www.lexaloffle.com", changeOrigin: true },
    },
  },
  test: {
    include: ["tests/unit/**/*.test.js"],
  },
});
