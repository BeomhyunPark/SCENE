import * as ort from "onnxruntime-web/webgpu";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import modelUrl from "./enlarge.onnx?url";

/** 한 조각씩 네 배로. 그래픽 장치가 있으면 그것으로, 없으면 CPU로. */
export type Piece = { id: number; size: number; pixels: Uint8ClampedArray };
let session: Promise<ort.InferenceSession> | null = null;

function open(gpu: boolean) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.origin).href };
  return ort.InferenceSession.create(new URL(modelUrl, self.location.origin).href, { executionProviders: gpu ? ["webgpu"] : ["wasm"] });
}

self.onmessage = async ({ data }: MessageEvent<{ gpu: boolean } | Piece>) => {
  try {
    if ("gpu" in data) {
      session = open(data.gpu);
      await session;
      self.postMessage({ ready: true });
      return;
    }
    const { id, size, pixels } = data;
    const count = size * size;
    const given = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) given[c * count + i] = pixels[i * 4 + c] / 255;
    const { out } = await (await session!).run({ in: new ort.Tensor("float32", given, [1, 3, size, size]) });
    const made = (await out.getData()) as Float32Array;
    const area = count * 16;
    const large = new Uint8ClampedArray(area * 4);
    for (let i = 0; i < area; i++) {
      for (let c = 0; c < 3; c++) large[i * 4 + c] = made[c * area + i] * 255;
      large[i * 4 + 3] = 255;
    }
    out.dispose();
    self.postMessage({ id, large }, { transfer: [large.buffer] });
  } catch (error) {
    self.postMessage({ failed: String(error) });
  }
};
