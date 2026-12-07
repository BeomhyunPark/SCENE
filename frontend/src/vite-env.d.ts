/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_MOCK?: "0" | "1";
}

/** qr-scanner's worker chunk, fetched ahead of a scan (#671); the library imports it itself. */
declare module "qr-scanner/qr-scanner-worker.min.js" {
  export function createWorker(): Worker;
}
