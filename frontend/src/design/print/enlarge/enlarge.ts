import { canvasOf, roomy, sizeOf, type Picture } from "../../compose";

/**
 * 그림의 화질을 네 배로 키운다. 이 기기에서 돌아서 크레딧이 들지 않고, 그림이 밖으로 나가지도 않는다. 모델은 Real-ESRGAN의
 * realesr-general-x4v3(BSD-3)이고 `source.py`가 이 파일로 바꿨다.
 */
const TIMES = 4;
/** 조각 하나와, 이음매가 생기지 않게 겹쳐 보는 가장자리. */
const CORE = 128;
const EDGE = 12;

type Reply = { ready: true } | { id: number; large: Uint8ClampedArray } | { failed: string };

export async function hasGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  return !!(await gpu?.requestAdapter().catch(() => null));
}

/** `part`는 쓰는 세로 구간(0~1). 현수막은 그림의 위아래를 잘라 쓰므로 나머지는 키우지 않는다. */
export async function enlarge(picture: Picture, part: [number, number], onProgress: (done: number) => void, signal: AbortSignal): Promise<Picture> {
  const { w, h } = sizeOf(picture);
  const source = canvasOf(w, h);
  source.context.drawImage(picture, 0, 0);
  // 큰 캔버스를 못 쓰는 기기에서는 네 배로 키운 것을 세 배 크기에 담는다.
  const kept = roomy(w * TIMES, h * TIMES) ? TIMES : 3;
  const target = canvasOf(w * kept, h * kept);
  target.context.drawImage(picture, 0, 0, w * kept, h * kept);

  const pieces: { x: number; y: number }[] = [];
  for (let y = Math.floor((part[0] * h) / CORE) * CORE; y < part[1] * h; y += CORE) for (let x = 0; x < w; x += CORE) pieces.push({ x, y });
  const gpu = await hasGpu();
  const crew = gpu ? 1 : Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  const size = CORE + EDGE * 2;
  let [next, done] = [0, 0];

  const work = () =>
    new Promise<void>((finish, fail) => {
      const worker = new Worker(new URL("./enlarge.worker.ts", import.meta.url), { type: "module" });
      const stop = (error?: unknown) => {
        worker.terminate();
        signal.removeEventListener("abort", aborted);
        if (error) fail(error);
        else finish();
      };
      const aborted = () => stop(signal.reason);
      if (signal.aborted) return stop(signal.reason);
      signal.addEventListener("abort", aborted);
      const give = () => {
        if (next >= pieces.length) return stop();
        const id = next++;
        const { x, y } = pieces[id];
        worker.postMessage({ id, size, pixels: around(source.context, x - EDGE, y - EDGE, size, w, h) });
      };
      worker.onerror = (event) => stop(new Error(event.message || "enlarge worker"));
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ("failed" in data) return stop(new Error(data.failed));
        if ("large" in data) {
          const { x, y } = pieces[data.id];
          const wide = size * TIMES;
          const piece = canvasOf(wide, wide);
          piece.context.putImageData(new ImageData(data.large as Uint8ClampedArray<ArrayBuffer>, wide, wide), 0, 0);
          target.context.drawImage(piece.canvas, EDGE * TIMES, EDGE * TIMES, CORE * TIMES, CORE * TIMES, x * kept, y * kept, CORE * kept, CORE * kept);
          onProgress(++done / pieces.length);
        }
        give();
      };
      worker.postMessage({ gpu });
    });
  await Promise.all(Array.from({ length: crew }, work));
  return target.canvas;
}

/** 그림 밖으로 나간 자리는 가장자리 점을 이어 붙인다. */
function around(context: CanvasRenderingContext2D, left: number, top: number, size: number, w: number, h: number): Uint8ClampedArray {
  const [x0, y0] = [Math.max(0, left), Math.max(0, top)];
  const [x1, y1] = [Math.min(w, left + size), Math.min(h, top + size)];
  const seen = context.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  if (x1 - x0 === size && y1 - y0 === size) return seen;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const from = ((Math.min(Math.max(top + y, y0), y1 - 1) - y0) * (x1 - x0) + Math.min(Math.max(left + x, x0), x1 - 1) - x0) * 4;
      out.set(seen.subarray(from, from + 4), (y * size + x) * 4);
    }
  return out;
}
