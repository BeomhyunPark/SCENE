/**
 * Where the on-device text reader for 일정표 붙여넣기 photos is served (#884). `vite.config.ts` copies the
 * Tesseract worker, cores and English data here; the paste screen loads them from here. The folder
 * carries the version so nginx may cache it for long.
 */
export const OCR_BASE = "/ocr/tesseract-6.0.1";

/** The same for the PDF reader of 기획서로 행사 만들기 (DEC-191): the pdf.js worker, its Korean CMaps and image decoders. */
export const PDF_BASE = "/ocr/pdfjs-6.5.438";
