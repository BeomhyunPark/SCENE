import { toCmyk, type Table } from "./cmyk";
import { cmykJpeg, type JpegWriter } from "./jpeg";

/** 띠를 받아 인쇄 색 JPEG으로 잇는다. 7천만 점을 셈하는 동안 화면이 멈추지 않게 따로 돈다. */
export type InkAsk = { table: Table; width: number; height: number } | { rgba: Uint8ClampedArray; rows: number } | { end: true };
let table: Table;
let jpeg: JpegWriter;
let cmyk = new Uint8Array(0);

self.onmessage = ({ data }: MessageEvent<InkAsk>) => {
  if ("table" in data) {
    table = data.table;
    jpeg = cmykJpeg(data.width, data.height, 90);
    return;
  }
  if ("end" in data) {
    const parts = jpeg.end();
    self.postMessage({ parts });
    return;
  }
  if (cmyk.length < data.rgba.length) cmyk = new Uint8Array(data.rgba.length);
  const out = cmyk.subarray(0, data.rgba.length);
  toCmyk(table, data.rgba, out);
  jpeg.rows(out, data.rows);
  self.postMessage({ rows: data.rows });
};
