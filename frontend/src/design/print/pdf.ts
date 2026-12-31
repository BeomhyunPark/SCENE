import type { Curve } from "./outline";

/**
 * 인쇄소에 보내는 한 쪽짜리 PDF: 바탕 그림(CMYK JPEG) 위에 글자 외곽선. 길이는 모두 mm이고 왼쪽 위가 (0, 0)이다. `bleed`는
 * 잘려 나가는 바깥 여백으로, 재단선은 `TrimBox`로 알린다. `scale`이 0.1이면 10분의 1 크기.
 */
export type Sheet = { width: number; height: number; bleed: number; scale: number };
export type Cmyk = number[];
export type Ink = { curves: Curve[]; color: Cmyk };
export type Art = { jpeg: Uint8Array[]; width: number; height: number };

const n = (value: number) => String(Math.round(value * 1000) / 1000);

/** `place`는 글자 자리를 mm로 바꾼다. */
export function pdfOf(sheet: Sheet, art: Art, inks: Ink[], place: (x: number, y: number) => [number, number]): Blob {
  const pt = (72 / 25.4) * sheet.scale;
  const { width, height, bleed } = sheet;
  const [fullW, fullH] = [(width + bleed * 2) * pt, (height + bleed * 2) * pt];
  const point = (at: number[]) => {
    const said: string[] = [];
    for (let i = 0; i < at.length; i += 2) {
      const [x, y] = place(at[i], at[i + 1]);
      said.push(n((bleed + x) * pt), n(fullH - (bleed + y) * pt));
    }
    return said.join(" ");
  };
  const color = (ink: Cmyk) => `${ink.map(n).join(" ")} k`;
  const content = [
    `q ${n(fullW)} 0 0 ${n(fullH)} 0 0 cm /Art Do Q`,
    ...inks.map((ink) => `${color(ink.color)}\n${ink.curves.map(({ op, at }) => (op === "Z" ? "h" : `${point(at)} ${op === "M" ? "m" : op === "L" ? "l" : "c"}`)).join("\n")}\nf`),
  ].join("\n");

  const text = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (...given: (string | Uint8Array)[]) => {
    for (const one of given) {
      const bytes = typeof one === "string" ? text.encode(one) : one;
      parts.push(bytes);
      length += bytes.length;
    }
  };
  const object = (head: string, ...stream: (string | Uint8Array)[]) => {
    offsets.push(length);
    add(`${offsets.length} 0 obj\n${head}\n`, ...(stream.length ? ["stream\n", ...stream, "\nendstream\n"] : []), "endobj\n");
  };
  add("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  const media = `[0 0 ${n(fullW)} ${n(fullH)}]`;
  const trim = `[${n(bleed * pt)} ${n(bleed * pt)} ${n((bleed + width) * pt)} ${n((bleed + height) * pt)}]`;
  object(`<< /Type /Page /Parent 2 0 R /MediaBox ${media} /BleedBox ${media} /TrimBox ${trim} /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>`);
  const size = art.jpeg.reduce((sum, part) => sum + part.length, 0);
  object(
    `<< /Type /XObject /Subtype /Image /Width ${art.width} /Height ${art.height} /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /DCTDecode /DecodeParms << /ColorTransform 0 >> /Length ${size} >>`,
    ...art.jpeg,
  );
  object(`<< /Length ${text.encode(content).length} >>`, content);
  const xref = length;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
