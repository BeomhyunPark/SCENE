import "@fontsource/east-sea-dokdo/index.css";
import "@fontsource/song-myung/index.css";
import "@fontsource/gowun-batang/700.css";
import "@fontsource/gasoek-one/index.css";
import "@fontsource/bagel-fat-one/index.css";
import "@fontsource/jua/index.css";
import "@fontsource/hahmlet/700.css";
import "@fontsource/nanum-brush-script/index.css";
import "../nameTag/fonts";

/**
 * 디자인에 쓰는 글꼴 (DEC-190). 모두 OFL이라 인쇄와 배포가 자유롭다. `up`과 `down`은 한글이 기준선 위아래로 차지하는 높이(크기의
 * 배수)이고, 서버 지시문(`DesignPrompts`)의 글자 폭과 같은 글꼴에서 잰 값이다. 글꼴 파일은 글자 묶음마다 나뉘어 있어, 쓰는 글자만
 * 내려받는다.
 */
type Face = { family: string; weight: number | null; up: number; down: number };
export const FACES: Record<string, Face> = {
  brush: { family: "'East Sea Dokdo'", weight: 400, up: 0.6, down: 0.18 },
  pen: { family: "'Nanum Brush Script'", weight: 400, up: 0.62, down: 0.3 },
  song: { family: "'Song Myung'", weight: 400, up: 0.8, down: 0.08 },
  batang: { family: "'Gowun Batang'", weight: 700, up: 0.84, down: 0.1 },
  hahm: { family: "'Hahmlet'", weight: 700, up: 0.8, down: 0.12 },
  block: { family: "'Gasoek One'", weight: 400, up: 0.84, down: 0.07 },
  round: { family: "'Bagel Fat One'", weight: 400, up: 0.82, down: 0.08 },
  jua: { family: "'Jua'", weight: 400, up: 0.78, down: 0.06 },
  poster: { family: "'Black Han Sans'", weight: 400, up: 0.78, down: 0.02 },
  /** 굵기를 고를 수 있는 것은 고딕뿐이다. */
  gothic: { family: "'Noto Sans KR'", weight: null, up: 0.85, down: 0.08 },
};

export const faceOf = (font: string): Face => FACES[font] ?? FACES.gothic;

export function cssFont(font: string, weight: number, size: number): string {
  const face = faceOf(font);
  return `${face.weight ?? weight} ${size}px ${face.family}, sans-serif`;
}

/** 캔버스는 글꼴이 올 때까지 기다리지 않으므로, 그리기 전에 쓸 글자의 글꼴을 모두 받아 둔다. */
export async function loadFaces(uses: { font: string; weight: number; text: string }[]): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const texts = new Map<string, string>();
  for (const { font, weight, text } of uses) {
    const key = cssFont(font, weight, 40);
    texts.set(key, (texts.get(key) ?? "") + text);
  }
  await Promise.all([...texts].map(([font, text]) => document.fonts.load(font, text).catch(() => [])));
}
