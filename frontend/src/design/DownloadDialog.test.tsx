import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { needsTap, saveFile } from "../components/saveFile";
import type { Design } from "./compose";
import { DownloadDialog } from "./DownloadDialog";
import { savePhoto } from "./photo";
import { enlarged, printJpg, printPdf } from "./print/printSheet";
import { PAPER } from "./print/sizes";

vi.mock("../components/saveFile", async (original) => ({ ...(await original<typeof import("../components/saveFile")>()), saveFile: vi.fn(), needsTap: vi.fn() }));
vi.mock("./photo", async (original) => ({ ...(await original<typeof import("./photo")>()), savePhoto: vi.fn() }));
vi.mock("./print/printSheet", () => ({ enlarged: vi.fn(), printJpg: vi.fn(), printPdf: vi.fn() }));

const design = { facts: { event: "여름 수련회" } } as Design;
const large = { ...design };
const file = new Blob(["x"]);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const names = (label: string) => [...screen.getByRole("group", { name: label }).children].map((one) => one.textContent);
const saved = () => vi.mocked(saveFile).mock.calls.map(([, name]) => name);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(saveFile).mockResolvedValue(true);
  vi.mocked(savePhoto).mockResolvedValue(true);
  vi.mocked(needsTap).mockReturnValue(false);
  vi.mocked(enlarged).mockResolvedValue(large);
  vi.mocked(printPdf).mockResolvedValue(file);
  vi.mocked(printJpg).mockResolvedValue(file);
});

it("사진은 누르면 바로 저장하고, 그림을 키우지 않는다", async () => {
  const onClose = vi.fn();
  render(<DownloadDialog design={design} shape="poster" onClose={onClose} />);
  expect(screen.queryByRole("group", { name: "크기" })).not.toBeInTheDocument();
  press("다운로드");
  expect(savePhoto).toHaveBeenCalledWith(design, "poster");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(enlarged).not.toHaveBeenCalled();
});

it("저장하지 않고 공유 창을 닫으면 그대로 있고, 사진을 못 그리면 알린다", async () => {
  const onClose = vi.fn();
  vi.mocked(savePhoto).mockResolvedValueOnce(false);
  render(<DownloadDialog design={design} shape="poster" onClose={onClose} />);
  press("다운로드");
  await Promise.resolve();
  expect(onClose).not.toHaveBeenCalled();
  vi.mocked(savePhoto).mockImplementationOnce(() => {
    throw new Error("no jpeg");
  });
  press("다운로드");
  expect(await screen.findByRole("alert")).toHaveTextContent("만들지 못했어요");
});

it("인쇄용은 키운 그림으로 고른 크기의 PDF를 만들어 저장하고 닫는다", async () => {
  const onClose = vi.fn();
  render(<DownloadDialog design={design} shape="poster" onClose={onClose} />);
  press("인쇄용");
  expect(names("크기")).toEqual(["A4", "A3", "A2"]);
  press("A3");
  press("다운로드");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(printPdf).toHaveBeenCalledWith(large, "poster", PAPER.poster.sizes[1], 1, expect.any(AbortSignal));
  expect(saved()).toEqual(["여름 수련회 포스터 A3.pdf"]);
});

it("실제 크기로 낼 수 없는 600×90cm는 10분의 1로 낸다", async () => {
  render(<DownloadDialog design={design} shape="banner" onClose={vi.fn()} />);
  press("인쇄용");
  expect(names("파일")).toEqual(["실제 크기 PDF", "10분의 1 PDF", "JPG"]);
  press("600×90cm");
  expect(names("파일")).toEqual(["10분의 1 PDF", "JPG"]);
  press("다운로드");
  await waitFor(() => expect(saved()).toEqual(["여름 수련회 현수막 600×90cm 10분의 1.pdf"]));
  expect(printPdf).toHaveBeenCalledWith(large, "banner", PAPER.banner.sizes[1], 0.1, expect.any(AbortSignal));
});

it("JPG로도 받는다", async () => {
  render(<DownloadDialog design={design} shape="banner" onClose={vi.fn()} />);
  press("인쇄용");
  press("JPG");
  press("다운로드");
  await waitFor(() => expect(saved()).toEqual(["여름 수련회 현수막 500×90cm.jpg"]));
});

it("iPhone에서 오래 걸린 파일은 다 만들었다고 알리고, 한 번 더 누르면 저장한다", async () => {
  vi.mocked(needsTap).mockReturnValue(true);
  const onClose = vi.fn();
  render(<DownloadDialog design={design} shape="poster" onClose={onClose} />);
  press("인쇄용");
  press("다운로드");
  expect(await screen.findByRole("status")).toHaveTextContent("다 만들었어요.");
  expect(saveFile).not.toHaveBeenCalled();
  press("다운로드");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(printPdf).toHaveBeenCalledTimes(1);
  expect(saved()).toEqual(["여름 수련회 포스터 A4.pdf"]);
});

it("못 만들면 알리고 다시 누를 수 있다", async () => {
  vi.mocked(printPdf).mockRejectedValueOnce(new Error("x"));
  const onClose = vi.fn();
  render(<DownloadDialog design={design} shape="poster" onClose={onClose} />);
  press("인쇄용");
  press("다운로드");
  expect(await screen.findByRole("alert")).toHaveTextContent("만들지 못했어요");
  press("다운로드");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it("닫으면 뒤에서 하던 일을 멈추고 파일을 저장하지 않는다", async () => {
  let finish: (made: Blob) => void = () => undefined;
  vi.mocked(printPdf).mockReturnValue(new Promise((done) => (finish = done)));
  const { unmount } = render(<DownloadDialog design={design} shape="poster" onClose={vi.fn()} />);
  press("인쇄용");
  press("다운로드");
  await waitFor(() => expect(printPdf).toHaveBeenCalled());
  const signal = vi.mocked(printPdf).mock.calls[0][4];
  unmount();
  expect(signal.aborted).toBe(true);
  finish(file);
  await Promise.resolve();
  expect(saveFile).not.toHaveBeenCalled();
});
