/**
 * Where the on-device text reader for 일정표 붙여넣기 photos is served (#884). `vite.config.ts` copies the
 * Tesseract worker, cores and English data here; the paste screen loads them from here. The folder
 * carries the version so nginx may cache it for long.
 */
export const OCR_BASE = "/ocr/tesseract-6.0.1";
