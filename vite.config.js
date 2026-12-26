import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { version } from "./package.json";
import { webAddress } from "./src/services/webAddress.js";

/** Requests to other sites for `npm run dev`, which the browser would refuse. */
const webRequests = {
  name: "web-requests",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/__web", async (request, response) => {
      const target = webAddress(new URL(request.url, "http://dev").searchParams.get("url"));
      // only for the app itself, not for other pages open in the browser
      if (!target || request.headers["sec-fetch-site"] !== "same-origin") return response.writeHead(403).end();
      try {
        const answer = await fetch(target, { signal: AbortSignal.timeout(20000) });
        if (!webAddress(answer.url)) return response.writeHead(403).end();
        response.writeHead(answer.status, {
          "x-final-url": answer.url,
          // never run as a page of the app
          "content-type": "application/octet-stream",
          "x-content-type-options": "nosniff",
        });
        response.end(Buffer.from(await answer.arrayBuffer()));
      } catch (e) {
        response.writeHead(502).end(e.message);
      }
    });
  },
};

export default defineConfig({
  base: "./",
  plugins: [vue(), webRequests],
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
