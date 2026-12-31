import type { Curve } from "./outline";

/**
 * 인쇄소에 보내는 한 쪽짜리 PDF: 바탕 그림(JPEG) 위에 글자 외곽선. 길이는 모두 mm이고, `bleed`는 잘려 나가는 바깥 여백이다.
 * 재단선은 `TrimBox`로 알린다.
 */
export type Sheet = { width: number; height: number; bleed: number };
export type Ink = { curves: Curve[]; color: [number, number, number] };

const PT = 72 / 25.4;
const n = (value: number) => String(Math.round(value * 1000) / 1000);

/** `unit`은 글자 자리 한 칸의 mm. */
export function pdfOf(sheet: Sheet, art: { jpeg: Uint8Array; width: number; height: number }, inks: Ink[], unit: number): Uint8Array {
  const [w, h, b] = [sheet.width * PT, sheet.height * PT, sheet.bleed * PT];
  const [fullW, fullH] = [w + b * 2, h + b * 2];
  const k = unit * PT;
  const point = (at: number[]) => at.map((value, i) => n(i % 2 ? fullH - b - value * k : b + value * k)).join(" ");
  const letters = inks.map(({ curves, color }) => {
    const path = curves.map(({ op, at }) => (op === "Z" ? "h" : `${point(at)} ${op === "M" ? "m" : op === "L" ? "l" : "c"}`)).join("\n");
    return `${color.map((value) => n(value / 255)).join(" ")} rg\n${path}\nf`;
  });
  const content = `q ${n(fullW)} 0 0 ${n(fullH)} 0 0 cm /Art Do Q\n${letters.join("\n")}\n`;

  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? text.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (head: string, stream?: string | Uint8Array) => {
    offsets.push(length);
    add(`${offsets.length} 0 obj\n${head}\n`);
    if (stream !== undefined) {
      add("stream\n");
      add(stream);
      add("\nendstream\n");
    }
    add("endobj\n");
  };
  add("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  const trim = `[${n(b)} ${n(b)} ${n(b + w)} ${n(b + h)}]`;
  const media = `[0 0 ${n(fullW)} ${n(fullH)}]`;
  object(`<< /Type /Page /Parent 2 0 R /MediaBox ${media} /BleedBox ${media} /TrimBox ${trim} /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>`);
  object(`<< /Type /XObject /Subtype /Image /Width ${art.width} /Height ${art.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${art.jpeg.length} >>`, art.jpeg);
  object(`<< /Length ${text.encode(content).length} >>`, content);
  const xref = length;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const file = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
