/**
 * 포스터 한 장으로 앞뒤 표지를 만든다 (DEC-181). 앞표지는 포스터 전체이고, A5와 비율이 다르면 남는 곳을 포스터
 * 가장자리 색으로 채운다. 뒤표지는 AI 디자인이면 앞표지의 그림을 이어 그린 것(DEC-190 §15)이고, 올린 포스터면 그
 * 왼쪽 가장자리 색을 옆으로 잇는다.
 */
export type CoverArt = { front: string; back: string; /** 뒤표지 아래쪽이 어두워 글자를 희게 쓴다. */ darkBack: boolean };

export const COVER_WIDTH = 1240;
export const COVER_HEIGHT = 1760;
const [WIDTH, HEIGHT] = [COVER_WIDTH, COVER_HEIGHT];
/** 가장자리로 읽는 두께(px). */
const EDGE = 40;
/** 가장자리 색을 이만큼의 단계로 뭉갠 뒤 늘린다. 그대로 늘이면 사진 포스터에서 줄무늬가 된다. */
const SOFT_STEPS = 12;

export type Place = { x: number; y: number; width: number; height: number };

/** 자르지 않고 A5 안에 가장 크게 놓는 자리. A 규격과 거의 같으면 꽉 채운다. */
export function posterPlace(width: number, height: number): Place {
  const scale = Math.min(WIDTH / width, HEIGHT / height);
  const cover = Math.max(WIDTH / width, HEIGHT / height);
  const used = cover / scale < 1.03 ? cover : scale;
  const placed = { width: width * used, height: height * used };
  return { x: (WIDTH - placed.width) / 2, y: (HEIGHT - placed.height) / 2, ...placed };
}

/** 뒤표지에서 글자가 놓이는 곳(왼쪽 아래)이 어두운가. */
export function darkFoot(back: CanvasImageSource & { width: number; height: number }): boolean {
  const { width, height } = back;
  const small = canvasOf(16, 2).context;
  small.drawImage(back, width * 0.08, height * 0.9, width * 0.5, height * 0.05, 0, 0, 16, 2);
  const { data } = small.getImageData(0, 0, 16, 2);
  let sum = 0;
  for (let at = 0; at < data.length; at += 4) sum += 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
  return sum / (data.length / 4) < 150;
}

async function loaded(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** `back`은 이 포스터의 그림을 이어 그려 둔 뒤표지. */
export async function coverArt(posterUrl: string, back: string | null = null): Promise<CoverArt> {
  const image = await loaded(posterUrl);
  const front = canvasOf(WIDTH, HEIGHT);
  const { x, y, width, height } = posterPlace(image.naturalWidth, image.naturalHeight);
  const [iw, ih] = [image.naturalWidth, image.naturalHeight];
  if (y > 0) {
    soften(front.context, image, [0, 0, iw, EDGE], [0, 0, WIDTH, y + 1]);
    soften(front.context, image, [0, ih - EDGE, iw, EDGE], [0, y + height - 1, WIDTH, HEIGHT - y - height + 1]);
  }
  if (x > 0) {
    soften(front.context, image, [0, 0, EDGE, ih], [0, 0, x + 1, HEIGHT]);
    soften(front.context, image, [iw - EDGE, 0, EDGE, ih], [x + width - 1, 0, WIDTH - x - width + 1, HEIGHT]);
  }
  front.context.imageSmoothingQuality = "high";
  front.context.drawImage(image, x, y, width, height);
  const made = front.canvas.toDataURL("image/jpeg", 0.92);
  if (back) return { front: made, back, darkBack: darkFoot(await loaded(back)) };
  const soft = canvasOf(WIDTH, HEIGHT);
  soften(soft.context, front.canvas, [0, 0, EDGE, HEIGHT], [0, 0, WIDTH, HEIGHT]);
  return { front: made, back: soft.canvas.toDataURL("image/jpeg", 0.92), darkBack: darkFoot(soft.canvas) };
}

type Box = [x: number, y: number, width: number, height: number];

/** `from`의 긴 쪽을 몇 단계 색으로 줄였다가 `to`에 부드럽게 펴서 그린다. */
function soften(target: CanvasRenderingContext2D, source: CanvasImageSource, from: Box, to: Box) {
  const tall = from[3] > from[2];
  // 한 번에 줄이면 사이 색을 건너뛰므로 절반씩 줄인다.
  let step = canvasOf(tall ? 4 : SOFT_STEPS * 64, tall ? SOFT_STEPS * 64 : 4);
  step.context.drawImage(source, ...from, 0, 0, step.canvas.width, step.canvas.height);
  for (let size = SOFT_STEPS * 32; size >= SOFT_STEPS; size /= 2) {
    const next = canvasOf(tall ? 1 : size, tall ? size : 1);
    next.context.drawImage(step.canvas, 0, 0, next.canvas.width, next.canvas.height);
    step = next;
  }
  target.imageSmoothingQuality = "high";
  target.drawImage(step.canvas, ...to);
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  return { canvas, context };
}
