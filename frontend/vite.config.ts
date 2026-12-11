import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { OCR_BASE } from "./src/ocrBase";
import { participantBundles, type BuiltFile } from "./src/pwa/participantPrecache";

/** Files the participant service worker keeps for the offline shell besides the bundles (B6 #549). */
const PWA_FILES = ["/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png"];

/**
 * Writes `dist/sw.js` from `pwa/participant-sw.js` with this build's participant JS/CSS list and a version taken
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
      // Only what the participant screens can load (#1170), not the operator screens' chunks.
      const bundles = participantBundles(bundle as unknown as Record<string, BuiltFile>);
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

/**
 * On-device text reading for 일정표 붙여넣기 photos (#884): the Tesseract worker, its LSTM cores and the
 * English data come from our own origin under {@link OCR_BASE}, never a CDN. Only the paste screen loads
 * them, when a photo is chosen.
 */
function ocrFiles(): Record<string, string> {
  const require = createRequire(import.meta.url);
  const tesseract = dirname(require.resolve("tesseract.js/package.json"));
  const core = dirname(createRequire(join(tesseract, "package.json")).resolve("tesseract.js-core/package.json"));
  const eng = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
  return {
    "worker.min.js": join(tesseract, "dist/worker.min.js"),
    "core/tesseract-core-lstm.wasm.js": join(core, "tesseract-core-lstm.wasm.js"),
    "core/tesseract-core-simd-lstm.wasm.js": join(core, "tesseract-core-simd-lstm.wasm.js"),
    "lang/eng.traineddata.gz": join(eng, "4.0.0_best_int/eng.traineddata.gz"),
  };
}

function ocrAssets(): Plugin {
  const files = ocrFiles();
  let outDir = "dist";
  return {
    name: "scene-ocr-assets",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0] ?? "";
        const source = path.startsWith(`${OCR_BASE}/`) ? files[path.slice(OCR_BASE.length + 1)] : undefined;
        if (!source) return next();
        response.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        response.end(readFileSync(source));
      });
    },
    writeBundle() {
      for (const [name, source] of Object.entries(files)) {
        const target = join(outDir, OCR_BASE, name);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(source, target);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), participantServiceWorker(), ocrAssets()],
  build: {
    // One stylesheet as before #1170: split CSS loads in fetch order, so rules shared by screens could
    // override each other differently depending on which screen opened first.
    cssCodeSplit: false,
  },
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
