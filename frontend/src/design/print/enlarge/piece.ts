/** 한 조각씩 네 배로. CPU로 도는 일꾼과 그래픽 장치로 도는 일꾼이 같은 일을 서로 다른 ONNX 런타임으로 한다. */
export type Opening = { wasm: Uint8Array<ArrayBuffer>; model: Uint8Array<ArrayBuffer> };
export type Piece = { id: number; size: number; pixels: Uint8ClampedArray };
export type Reply = { ready: true } | { id: number; large: Uint8ClampedArray } | { failed: string };
type Ort = typeof import("onnxruntime-web/wasm");
type Session = import("onnxruntime-web/wasm").InferenceSession;

export function serve(ort: Ort, provider: "wasm" | "webgpu") {
  let session: Session | null = null;
  self.onmessage = async ({ data }: MessageEvent<Opening | Piece>) => {
    try {
      if ("model" in data) {
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmBinary = data.wasm;
        session = await ort.InferenceSession.create(data.model, { executionProviders: [provider] });
        self.postMessage({ ready: true });
        return;
      }
      const { id, size, pixels } = data;
      const count = size * size;
      const given = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) given[c * count + i] = pixels[i * 4 + c] / 255;
      const { out } = await session!.run({ in: new ort.Tensor("float32", given, [1, 3, size, size]) });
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
}
