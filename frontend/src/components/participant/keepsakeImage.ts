/*
 * The picture a participant keeps after the event (DEC-184): the event's name, its days and place, and the
 * person's own group. Drawn on the phone, so no server keeps it. Nobody else's name is on it, because it is shared.
 */
import "@fontsource/noto-sans-kr/korean-900.css";
import "@fontsource/noto-sans-kr/latin-900.css";

export type KeepsakeText = {
  name: string;
  /** "2027. 2. 25–27" */
  days: string;
  place: string | null;
  group: string | null;
};
export type KeepsakeStyle = "print" | "full";

export const KEEPSAKE_WIDTH = 1080;
export const KEEPSAKE_HEIGHT = 1350;
const FAMILY = '"Noto Sans KR", sans-serif';
const PAD = 64;

export async function keepsakeImage(text: KeepsakeText, poster: HTMLImageElement | null, style: KeepsakeStyle): Promise<Blob> {
  const all = [text.name, text.days, text.place, text.group, "SCENE"].join(" ");
  await Promise.all([500, 700, 900].map((weight) => document.fonts.load(`${weight} 40px "Noto Sans KR"`, all))).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = KEEPSAKE_WIDTH;
  canvas.height = KEEPSAKE_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  if (style === "print") drawPrint(context, text, poster);
  else drawFull(context, text, poster);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), "image/png");
  });
}

/** A white photo print: the picture on top, the words in the margin below. */
function drawPrint(context: CanvasRenderingContext2D, text: KeepsakeText, poster: HTMLImageElement | null) {
  context.fillStyle = "#fbfaf7";
  context.fillRect(0, 0, KEEPSAKE_WIDTH, KEEPSAKE_HEIGHT);

  const inner = KEEPSAKE_WIDTH - PAD * 2;
  const title = fitLines(context, text.name, inner, 2, 68, 44, 900);
  const titleHeight = title.lines.length * title.size * 1.25;
  const bottom = KEEPSAKE_HEIGHT - PAD;
  const textTop = bottom - 118 - titleHeight;
  const picture = { x: PAD, y: PAD, width: inner, height: textTop - PAD - 40 };

  context.save();
  context.beginPath();
  context.roundRect(picture.x, picture.y, picture.width, picture.height, 10);
  context.clip();
  if (poster) drawPoster(context, poster, picture, 36, 0.22);
  else drawDawn(context, picture);
  context.restore();

  context.fillStyle = "#132125";
  drawLines(context, title, PAD, textTop, 900);

  const metaTop = textTop + titleHeight + 22;
  let chip = 0;
  if (text.group) {
    context.font = `700 42px ${FAMILY}`;
    const label = cut(context, text.group, 400);
    chip = context.measureText(label).width + 60;
    context.fillStyle = "#0e6a7a";
    context.beginPath();
    context.roundRect(PAD + inner - chip, metaTop + 8, chip, 80, 40);
    context.fill();
    context.fillStyle = "#ffffff";
    context.textBaseline = "middle";
    context.fillText(label, PAD + inner - chip + 30, metaTop + 50);
  }
  context.textBaseline = "top";
  context.fillStyle = "#4a5b5f";
  context.font = `500 36px ${FAMILY}`;
  context.fillText(text.days, PAD, metaTop);
  if (text.place) context.fillText(cut(context, text.place, inner - chip - (chip ? 32 : 0)), PAD, metaTop + 52);
}

/** The picture edge to edge, white words over it. */
function drawFull(context: CanvasRenderingContext2D, text: KeepsakeText, poster: HTMLImageElement | null) {
  const whole = { x: 0, y: 0, width: KEEPSAKE_WIDTH, height: KEEPSAKE_HEIGHT };
  const inner = KEEPSAKE_WIDTH - PAD * 2;
  const title = fitLines(context, text.name, inner, 3, poster ? 64 : 104, 44, 900);
  const titleHeight = title.lines.length * title.size * 1.25;
  const meta = [text.days, text.place].filter(Boolean).join(" · ");
  const groupHeight = text.group ? 104 : 0;
  const textTop = KEEPSAKE_HEIGHT - PAD - 8 - 60 - titleHeight - groupHeight;
  if (poster) {
    drawBlurred(context, poster, whole, 0.45);
    const area = { x: PAD, y: PAD, width: inner, height: textTop - PAD - 44 };
    drawContained(context, poster, area);
  } else {
    drawDawn(context, whole, 0.42);
  }
  const shade = context.createLinearGradient(0, textTop - 60, 0, KEEPSAKE_HEIGHT);
  shade.addColorStop(0, "rgb(5 24 30 / 0%)");
  shade.addColorStop(1, "rgb(5 24 30 / 70%)");
  context.fillStyle = shade;
  if (!poster) context.fillRect(0, textTop - 60, KEEPSAKE_WIDTH, KEEPSAKE_HEIGHT);

  let y = textTop;
  if (text.group) {
    context.font = `700 40px ${FAMILY}`;
    const label = cut(context, text.group, inner - 56);
    const width = context.measureText(label).width + 56;
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.roundRect(PAD, y, width, 76, 38);
    context.fill();
    context.fillStyle = "#084652";
    context.textBaseline = "middle";
    context.fillText(label, PAD + 28, y + 40);
    y += groupHeight;
  }
  context.fillStyle = "#ffffff";
  drawLines(context, title, PAD, y, 900);
  y += titleHeight + 16;
  context.textBaseline = "top";
  context.font = `500 36px ${FAMILY}`;
  context.fillText(cut(context, meta, inner), PAD, y);
}

type Box = { x: number; y: number; width: number; height: number };

function drawPoster(context: CanvasRenderingContext2D, poster: HTMLImageElement, box: Box, margin: number, dark: number) {
  drawBlurred(context, poster, box, dark);
  drawContained(context, poster, { x: box.x + margin, y: box.y + margin, width: box.width - margin * 2, height: box.height - margin * 2 });
}

/** Shrunk to a few pixels and stretched back: a blur every browser draws (Safari has no canvas filter). */
function drawBlurred(context: CanvasRenderingContext2D, poster: HTMLImageElement, box: Box, dark: number) {
  const tiny = document.createElement("canvas");
  tiny.width = 6;
  tiny.height = Math.max(1, Math.round((6 * box.height) / box.width));
  const small = tiny.getContext("2d");
  if (!small) return;
  const cover = Math.max(tiny.width / poster.naturalWidth, tiny.height / poster.naturalHeight);
  const width = poster.naturalWidth * cover;
  const height = poster.naturalHeight * cover;
  small.imageSmoothingQuality = "high";
  small.drawImage(poster, (tiny.width - width) / 2, (tiny.height - height) / 2, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(tiny, box.x, box.y, box.width, box.height);
  context.fillStyle = `rgb(0 0 0 / ${Math.round(dark * 100)}%)`;
  context.fillRect(box.x, box.y, box.width, box.height);
}

function drawContained(context: CanvasRenderingContext2D, poster: HTMLImageElement, box: Box) {
  const scale = Math.min(box.width / poster.naturalWidth, box.height / poster.naturalHeight);
  const width = poster.naturalWidth * scale;
  const height = poster.naturalHeight * scale;
  const x = box.x + (box.width - width) / 2;
  const y = box.y + (box.height - height) / 2;
  context.save();
  context.shadowColor = "rgb(0 0 0 / 35%)";
  context.shadowBlur = 48;
  context.shadowOffsetY = 16;
  context.fillStyle = "#000";
  context.beginPath();
  context.roundRect(x, y, width, height, 14);
  context.fill();
  context.restore();
  context.save();
  context.beginPath();
  context.roundRect(x, y, width, height, 14);
  context.clip();
  context.drawImage(poster, x, y, width, height);
  context.restore();
}

/** No poster: a dawn over hills, in SCENE's own light. */
function drawDawn(context: CanvasRenderingContext2D, box: Box, rise = 0.6) {
  const { x, y, width: w, height: h } = box;
  const sky = context.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#0b3f4b");
  sky.addColorStop(0.32 * (rise / 0.6), "#2f8a99");
  sky.addColorStop(0.56 * (rise / 0.6), "#93d9cc");
  sky.addColorStop(0.72 * (rise / 0.6), "#fbe3bd");
  context.fillStyle = sky;
  context.fillRect(x, y, w, h);

  const sunX = x + w * 0.62;
  const sunY = y + h * rise;
  const glow = context.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.62);
  glow.addColorStop(0, "rgb(255 244 214 / 95%)");
  glow.addColorStop(0.18, "rgb(255 230 180 / 60%)");
  glow.addColorStop(1, "rgb(255 220 170 / 0%)");
  context.fillStyle = glow;
  context.fillRect(x, y, w, h);
  context.fillStyle = "#fffaf0";
  context.beginPath();
  context.arc(sunX, sunY, w * 0.085, 0, Math.PI * 2);
  context.fill();

  const hill = (color: string, points: [number, number][]) => {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y + h);
    context.lineTo(x, y + h * points[0][1]);
    for (let i = 1; i < points.length; i += 1) {
      const [px, py] = points[i - 1];
      const [nx, ny] = points[i];
      const mid = x + (w * (px + nx)) / 2;
      context.bezierCurveTo(mid, y + h * py, mid, y + h * ny, x + w * nx, y + h * ny);
    }
    context.lineTo(x + w, y + h);
    context.closePath();
    context.fill();
  };
  const up = 0.6 - rise;
  const at = (points: [number, number][]) => points.map(([px, py]): [number, number] => [px, py - up]);
  hill("#7fbdb8", at([[0, 0.66], [0.25, 0.6], [0.55, 0.69], [0.82, 0.62], [1, 0.66]]));
  hill("#3f8d93", at([[0, 0.72], [0.3, 0.77], [0.62, 0.7], [1, 0.76]]));
  hill("#14606d", at([[0, 0.86], [0.35, 0.78], [0.7, 0.86], [1, 0.81]]));
  hill("#083c47", at([[0, 0.9], [0.4, 0.94], [0.75, 0.88], [1, 0.92]]));
}

type Lines = { lines: string[]; size: number };

/** The biggest size at which the words take `max` lines or fewer; past the smallest size the last line is cut. */
function fitLines(context: CanvasRenderingContext2D, words: string, width: number, max: number, big: number, small: number, weight: number): Lines {
  for (let size = big; ; size -= 4) {
    context.font = `${weight} ${size}px ${FAMILY}`;
    const lines = wrap(context, words, width);
    if (lines.length <= max) return { lines, size };
    if (size <= small) {
      const kept = lines.slice(0, max);
      kept[max - 1] = cut(context, `${lines.slice(max - 1).join(" ")}`, width);
      return { lines: kept, size };
    }
  }
}

function wrap(context: CanvasRenderingContext2D, words: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    // A word wider than the picture breaks between letters.
    for (const letter of word) {
      if (line && context.measureText(line + letter).width > width) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawLines(context: CanvasRenderingContext2D, { lines, size }: Lines, x: number, top: number, weight: number) {
  context.font = `${weight} ${size}px ${FAMILY}`;
  context.textBaseline = "middle";
  lines.forEach((line, index) => context.fillText(line, x, top + size * 1.25 * (index + 0.5)));
}

function cut(context: CanvasRenderingContext2D, words: string, width: number): string {
  if (context.measureText(words).width <= width) return words;
  const letters = [...words];
  while (letters.length > 1 && context.measureText(`${letters.join("").trimEnd()}…`).width > width) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}
