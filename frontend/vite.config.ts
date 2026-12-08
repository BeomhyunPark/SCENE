import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** Files the participant service worker keeps for the offline shell besides the bundles (B6 #549). */
const PWA_FILES = ["/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png"];

/**
 * Writes `dist/sw.js` from `pwa/participant-sw.js` with this build's JS/CSS list and a version taken
 * from the list and `index.html`, so every deploy that changes the page installs a new worker.
 * Build only: the dev server never serves `sw.js`, so the MSW mock worker has the dev origin to itself.
 */
function participantServiceWorker(): Plugin {
  let outDir = "dist";
  return {
    name: "scene-participant-sw",
    apply: "build",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    writeBundle(_options, bundle) {
      const bundles = Object.keys(bundle)
        .filter((file) => file.startsWith("assets/") && /\.(js|css)$/.test(file))
        .map((file) => `/${file}`)
        .sort();
      const precache = [...PWA_FILES, ...bundles];
      const index = readFileSync(join(outDir, "index.html"), "utf8");
      const version = createHash("sha256").update(JSON.stringify(precache)).update(index).digest("hex").slice(0, 12);
      const source = readFileSync(new URL("./pwa/participant-sw.js", import.meta.url), "utf8")
        .replace('"__SCENE_SW_VERSION__"', JSON.stringify(version))
        .replace("__SCENE_SW_PRECACHE__", JSON.stringify(precache));
      writeFileSync(join(outDir, "sw.js"), source);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), participantServiceWorker()],
  server: {
    proxy: {
      "/api": {
        target: process.env.SCENE_API_PROXY_TARGET ?? "http://localhost:8080",
        changeOrigin: false,
      },
      // Google sign-in (#232) runs on the backend; the callback must reach it on this origin.
      "/oauth2": { target: process.env.SCENE_API_PROXY_TARGET ?? "http://localhost:8080", changeOrigin: false },
      "/login/oauth2": { target: process.env.SCENE_API_PROXY_TARGET ?? "http://localhost:8080", changeOrigin: false },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
  },
});
