/** 포스터에서 대표색 하나를 고른다: 선명한 색 가운데 가장 넓은 색. 흰 글씨가 읽히도록 너무 밝으면 어둡게 한다. */
export async function posterColor(url: string): Promise<string> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, 48, 48);
  const { data } = context.getImageData(0, 0, 48, 48);
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b);
    const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
    if (sat < 0.25 || max < 90) continue;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bins.set(key, { n: bin.n + sat, r: bin.r + r * sat, g: bin.g + g * sat, b: bin.b + b * sat });
  }
  const best = [...bins.values()].sort((a, b) => b.n - a.n)[0];
  if (!best) return "#1f3f77";
  let rgb = [best.r / best.n, best.g / best.n, best.b / best.n];
  const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  if (light > 125) rgb = rgb.map((v) => (v * 125) / light);
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}
