import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fileOf, needsTap, saveFile } from "./saveFile";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const picture = new Blob(["x"], { type: "image/jpeg" });
const share = vi.fn();
const clicked: string[] = [];

/** jsdom의 navigator에는 공유가 없다. `active`는 방금 누른 뒤인지. */
function onPhone(userAgent: string, active: boolean) {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 5, share, canShare: () => true, userActivation: { isActive: active } });
}

beforeEach(() => {
  vi.useFakeTimers();
  clicked.length = 0;
  share.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:made"), revokeObjectURL: vi.fn() }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.download);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("iPhone은 공유 창으로 저장한다", async () => {
  onPhone(IPHONE, true);
  expect(await saveFile(picture, "봄 / 여름.jpg")).toBe(true);
  expect(share.mock.calls[0][0].files[0].name).toBe("봄   여름.jpg");
  expect(clicked).toEqual([]);
});

it("공유 창을 그냥 닫으면 아무것도 저장하지 않고, 창이 열리지 않으면 파일로 받는다", async () => {
  onPhone(IPHONE, true);
  share.mockRejectedValueOnce(new DOMException("closed", "AbortError"));
  expect(await saveFile(picture, "포스터.jpg")).toBe(false);
  expect(clicked).toEqual([]);
  share.mockRejectedValueOnce(new DOMException("no tap", "NotAllowedError"));
  expect(await saveFile(picture, "포스터.jpg")).toBe(true);
  expect(clicked).toEqual(["포스터.jpg"]);
});

it("그 밖의 기기는 파일로 받고, 받을지 묻는 동안 파일을 지우지 않는다", async () => {
  await saveFile(picture, "포스터.jpg");
  expect(clicked).toEqual(["포스터.jpg"]);
  vi.advanceTimersByTime(30_000);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  vi.advanceTimersByTime(30_000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:made");
});

it("누른 지 오래된 iPhone에서만 한 번 더 눌러야 한다", () => {
  const file = fileOf(picture, "포스터.pdf");
  onPhone(IPHONE, false);
  expect(needsTap(file)).toBe(true);
  onPhone(IPHONE, true);
  expect(needsTap(file)).toBe(false);
  onPhone("Android Chrome", false);
  expect(needsTap(file)).toBe(false);
});
