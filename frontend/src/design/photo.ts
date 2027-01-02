import { saveFile } from "../components/saveFile";
import { draw, jpegUrl, type Design } from "./compose";

/** 메신저와 SNS에 올리는 사진의 폭(px). iPhone이 그릴 수 있는 1,677만 점 안이다. */
const WIDTH = { poster: 2000, card: 1200, banner: 4000 } as const;
export const PIECE_NAME = { poster: "포스터", card: "카톡 카드", banner: "현수막" } as const;

/**
 * 화면에 보이는 그대로를 사진으로 저장한다. iPhone은 누른 바로 그때가 아니면 공유 창을 열어 주지 않아서, 기다리는 일 없이 한 번에 그려서
 * 넘긴다.
 */
export function savePhoto(design: Design, shape: keyof typeof WIDTH): Promise<boolean> {
  const url = jpegUrl(draw(design, shape, WIDTH[shape]), 0.92);
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (letter) => letter.charCodeAt(0));
  return saveFile(new Blob([bytes], { type: "image/jpeg" }), `${design.facts.event} ${PIECE_NAME[shape]}.jpg`);
}
