import { afterEach, describe, expect, it, vi } from "vitest";
import { CameraError, scanRegion, startQrCamera } from "./qrCamera";

const loader = vi.hoisted(() => ({ fail: 0, loads: 0 }));

vi.mock("qr-scanner", async (importOriginal) => {
  loader.loads += 1;
  if (loader.fail > 0) {
    loader.fail -= 1;
    throw new TypeError("Failed to fetch dynamically imported module");
  }
  return importOriginal();
});

function stubCamera(getUserMedia: () => Promise<MediaStream>, secure = true) {
  vi.stubGlobal("isSecureContext", secure);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof CameraError) return error.reason;
    throw error;
  }
  throw new Error("expected a failure");
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("startQrCamera", () => {
  it("refuses outside a secure context without asking for the camera", async () => {
    const getUserMedia = vi.fn();
    stubCamera(getUserMedia, false);
    expect(await failure(startQrCamera(document.createElement("video"), () => {}))).toBe("insecure");
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("says unsupported without mediaDevices", async () => {
    vi.stubGlobal("isSecureContext", true);
    expect(await failure(startQrCamera(document.createElement("video"), () => {}))).toBe("unsupported");
  });

  it.each([
    ["NotAllowedError", "denied"],
    ["NotFoundError", "no-camera"],
    ["OverconstrainedError", "no-camera"],
    ["NotReadableError", "busy"],
    ["TypeError", "failed"],
  ])("maps %s to %s", async (name, reason) => {
    stubCamera(() => Promise.reject(new DOMException("x", name)));
    expect(await failure(startQrCamera(document.createElement("video"), () => {}))).toBe(reason);
  });

  it("asks for the rear camera without audio", async () => {
    const getUserMedia = vi.fn(() => Promise.reject(new DOMException("x", "NotAllowedError")));
    stubCamera(getUserMedia);
    await failure(startQrCamera(document.createElement("video"), () => {}));
    expect(getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ audio: false, video: expect.objectContaining({ facingMode: { ideal: "environment" } }) }),
    );
  });

  it("stops the tracks when the video cannot play", async () => {
    const track = { stop: vi.fn() };
    stubCamera(() => Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream));
    const video = document.createElement("video");
    Object.defineProperty(video, "srcObject", { configurable: true, writable: true, value: null });
    video.play = () => Promise.reject(new Error("no"));
    expect(await failure(startQrCamera(video, () => {}))).toBe("failed");
    expect(track.stop).toHaveBeenCalled();
  });

  it("says the connection dropped when the decoder cannot load offline (#671)", async () => {
    vi.resetModules();
    loader.fail = 1;
    const { startQrCamera: start, CameraError: Failure } = await import("./qrCamera");
    const track = { stop: vi.fn() };
    stubCamera(() => Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const video = document.createElement("video");
    Object.defineProperty(video, "srcObject", { configurable: true, writable: true, value: null });
    video.play = () => Promise.resolve();
    const reason = await start(video, () => {}).catch((error: unknown) => (error instanceof Failure ? error.reason : error));
    expect(reason).toBe("offline");
    expect(track.stop).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe("preloadQrScanner", () => {
  it("loads once and tries again after a failed load (#671)", async () => {
    vi.resetModules();
    loader.fail = 1;
    loader.loads = 0;
    const { preloadQrScanner: preload } = await import("./qrCamera");
    await expect(preload()).rejects.toThrow();
    const first = preload();
    await expect(first).resolves.toHaveProperty("default");
    expect(preload()).toBe(first);
    expect(loader.loads).toBe(2);
  });
});

describe("scanRegion (#791)", () => {
  it("crops the centred square under the frame and scales it down", () => {
    expect(scanRegion(1280, 720)).toEqual({
      x: 352,
      y: 72,
      width: 576,
      height: 576,
      downScaledWidth: 480,
      downScaledHeight: 480,
    });
  });

  it("works for a portrait camera as iOS reports it", () => {
    const region = scanRegion(720, 1280);
    expect(region).toMatchObject({ x: 72, y: 352, width: 576, height: 576 });
  });

  it("does not scale a small camera up", () => {
    expect(scanRegion(640, 480)).toMatchObject({ width: 384, downScaledWidth: 384 });
  });
});
