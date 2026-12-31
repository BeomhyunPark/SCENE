import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { saveFile } from "../../components/saveFile";
import type { Design } from "../compose";
import { PrintDialog } from "./PrintDialog";
import { enlarged, printJpg, printPdf } from "./printSheet";
import { PAPER } from "./sizes";

vi.mock("../../components/saveFile", () => ({ saveFile: vi.fn() }));
vi.mock("./printSheet", () => ({ enlarged: vi.fn(), printJpg: vi.fn(), printPdf: vi.fn() }));

const design = { facts: { event: "여름 수련회" } } as Design;
const large = { ...design };
const file = new Blob(["x"]);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const names = (label: string) => [...screen.getByRole("group", { name: label }).children].map((one) => one.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(enlarged).mockResolvedValue(large);
  vi.mocked(printPdf).mockResolvedValue(file);
  vi.mocked(printJpg).mockResolvedValue(file);
});

it("키운 그림으로 고른 크기의 PDF를 만들어 내려받고 닫는다", async () => {
  const onClose = vi.fn();
  render(<PrintDialog design={design} shape="poster" onClose={onClose} />);
  expect(names("크기")).toEqual(["A4", "A3", "A2"]);
  press("A3");
  press("다운로드");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(printPdf).toHaveBeenCalledWith(large, "poster", PAPER.poster.sizes[1], 1, expect.any(AbortSignal));
  expect(saveFile).toHaveBeenCalledWith(file, "여름 수련회 포스터 A3.pdf");
});

it("실제 크기로 낼 수 없는 600×90cm는 10분의 1로 낸다", async () => {
  render(<PrintDialog design={design} shape="banner" onClose={vi.fn()} />);
  expect(names("파일")).toEqual(["실제 크기 PDF", "10분의 1 PDF", "JPG"]);
  press("600×90cm");
  expect(names("파일")).toEqual(["10분의 1 PDF", "JPG"]);
  press("다운로드");
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith(file, "여름 수련회 현수막 600×90cm 10분의 1.pdf"));
  expect(printPdf).toHaveBeenCalledWith(large, "banner", PAPER.banner.sizes[1], 0.1, expect.any(AbortSignal));
});

it("JPG로도 받는다", async () => {
  render(<PrintDialog design={design} shape="banner" onClose={vi.fn()} />);
  press("JPG");
  press("다운로드");
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith(file, "여름 수련회 현수막 500×90cm.jpg"));
});

it("못 만들면 알리고 다시 누를 수 있다", async () => {
  vi.mocked(printPdf).mockRejectedValueOnce(new Error("x"));
  const onClose = vi.fn();
  render(<PrintDialog design={design} shape="poster" onClose={onClose} />);
  press("다운로드");
  expect(await screen.findByRole("alert")).toHaveTextContent("만들지 못했어요");
  press("다운로드");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it("닫으면 뒤에서 하던 일을 멈추고 파일을 내려받지 않는다", async () => {
  let finish: (made: Blob) => void = () => undefined;
  vi.mocked(printPdf).mockReturnValue(new Promise((done) => (finish = done)));
  const { unmount } = render(<PrintDialog design={design} shape="poster" onClose={vi.fn()} />);
  press("다운로드");
  await waitFor(() => expect(printPdf).toHaveBeenCalled());
  const signal = vi.mocked(printPdf).mock.calls[0][4];
  unmount();
  expect(signal.aborted).toBe(true);
  finish(file);
  await Promise.resolve();
  expect(saveFile).not.toHaveBeenCalled();
});
