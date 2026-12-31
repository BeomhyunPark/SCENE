import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { OCR_BASE, PDF_BASE } from "./src/ocrBase";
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
    [`${OCR_BASE}/worker.min.js`]: join(tesseract, "dist/worker.min.js"),
    [`${OCR_BASE}/core/tesseract-core-lstm.wasm.js`]: join(core, "tesseract-core-lstm.wasm.js"),
    [`${OCR_BASE}/core/tesseract-core-simd-lstm.wasm.js`]: join(core, "tesseract-core-simd-lstm.wasm.js"),
    [`${OCR_BASE}/lang/eng.traineddata.gz`]: join(eng, "4.0.0_best_int/eng.traineddata.gz"),
  };
}

/**
 * The PDF reader of 기획서로 행사 만들기 (DEC-191), from our own origin too. The worker is served as `.js`, a
 * type nginx knows. Of the CMaps only the Korean ones: other PDFs bring their own.
 */
function pdfFiles(): Record<string, string> {
  const pdf = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
  const korean = readdirSync(join(pdf, "cmaps")).filter((name) => /^(?:Adobe-Korea1|KSC|UniKS)/.test(name));
  return Object.fromEntries([
    [`${PDF_BASE}/worker.min.js`, join(pdf, "legacy/build/pdf.worker.min.mjs")],
    ...korean.map((name) => [`${PDF_BASE}/cmaps/${name}`, join(pdf, "cmaps", name)]),
    ...["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"].map((name) => [`${PDF_BASE}/wasm/${name}`, join(pdf, "wasm", name)]),
  ]);
}

function ocrAssets(): Plugin {
  const files = { ...ocrFiles(), ...pdfFiles() };
  let outDir = "dist";
  return {
    name: "scene-ocr-assets",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0] ?? "";
        const source = files[path];
        if (!source) return next();
        response.setHeader("Content-Type", path.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        response.end(readFileSync(source));
      });
    },
    writeBundle() {
      for (const [name, source] of Object.entries(files)) {
        const target = join(outDir, name);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(source, target);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), participantServiceWorker(), ocrAssets()],
  // Pre-bundling moves the ONNX runtime away from its .wasm file.
  optimizeDeps: { exclude: ["onnxruntime-web"] },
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
