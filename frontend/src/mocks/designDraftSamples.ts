import type { Letters, Slot, WideLetters } from "../api/eventDesignAi";
import giraffeBanner from "./design/giraffe-banner.jpg";
import giraffeLandscape from "./design/giraffe-landscape.jpg";
import giraffePortrait from "./design/giraffe-portrait.jpg";
import giraffeSign from "./design/giraffe-sign.jpg";
import lakeBanner from "./design/lake-banner.jpg";
import lakeCover from "./design/lake-cover.jpg";
import lakeLandscape from "./design/lake-landscape.jpg";
import lakePortrait from "./design/lake-portrait.jpg";
import lakeSign from "./design/lake-sign.jpg";
import soundBanner from "./design/sound-banner.jpg";
import soundLandscape from "./design/sound-landscape.jpg";
import soundPortrait from "./design/sound-portrait.jpg";
import soundSign from "./design/sound-sign.jpg";

/**
 * AI 디자인을 시험 삼아 돌려 나온 결과 셋(GPT Image 2.5의 그림, Claude의 글자 자리). 가짜 서버에서만 쓴다: 실제 서버는 행사마다 새로
 * 만들고, 이 그림들은 배포되는 앱에 들어가지 않는다.
 */
export type DesignSample = { title: string; portrait: string; landscape: string; banner: string; sign: string; /** 펼친 책자 표지. 없으면 그 그림만 실패한 시안이다. */ cover: string | null; letters: Letters; wide: WideLetters };

const slot = (name: Slot["slot"], x: number, y: number, size: number, color: string, extra: Partial<Slot> = {}): Slot => ({
  slot: name, text: "", x, y, size, font: "gothic", weight: 700, color, align: "left", tracking: 0, rotate: 0, vertical: false, ...extra,
});

const FOAM = "#f4f2e6";
const LIFE = "#ff8a3d";
const splash = (x: number, y: number, size: number, extra: Partial<Slot> = {}) => slot("title", x, y, size, FOAM, { text: "풍덩", font: "brush", weight: 400, rotate: -4, ...extra });

const BLUE = "#1c51ad";
const BROWN = "#5a2c0c";
const knock = (text: string, x: number, y: number, size: number, extra: Partial<Slot> = {}) => slot("title", x, y, size, BLUE, { text, font: "round", weight: 400, ...extra });

const SAND = "#f4dcb4";
const GLOW = "#f7a870";
const sound = (text: string, x: number, y: number, size: number) => slot("title", x, y, size, SAND, { text, font: "hahm", align: "center" });

export const DESIGN_SAMPLES: DesignSample[] = [
  {
    title: "풍덩",
    portrait: lakePortrait,
    landscape: lakeLandscape,
    banner: lakeBanner,
    sign: lakeSign,
    cover: lakeCover,
    letters: {
      font: "brush",
      palette: { paper: "#f2efe3", ink: "#0c2a30", color: "#0f4f57", onArt: FOAM },
      poster: [
        splash(60, 420, 444),
        slot("dates", 70, 590, 100, LIFE, { weight: 900 }),
        slot("days", 74, 644, 34, FOAM),
        slot("event", 72, 1118, 34, FOAM),
        slot("place", 72, 1170, 34, FOAM),
        slot("church", 72, 1222, 34, FOAM),
      ],
    },
    wide: {
      bannerY: 0.5,
      card: [splash(330, 440, 470), slot("dates", 370, 655, 128, LIFE, { weight: 900 }), slot("event", 374, 790, 52, FOAM), slot("place", 374, 866, 52, FOAM)],
      tag: [splash(572, 620, 560, { align: "center" })],
      banner: [
        splash(1250, 865, 880),
        slot("event", 2576, 235, 130, FOAM),
        slot("dates", 2576, 615, 320, LIFE, { weight: 900 }),
        slot("days", 4054, 615, 115, FOAM),
        slot("place", 2576, 865, 130, FOAM),
      ],
    },
  },
  {
    title: "똑똑, 기린!",
    portrait: giraffePortrait,
    landscape: giraffeLandscape,
    banner: giraffeBanner,
    sign: giraffeSign,
    cover: null,
    letters: {
      font: "round",
      palette: { paper: "#ffe566", ink: BROWN, color: BLUE, onArt: BLUE },
      poster: [
        slot("event", 500, 1000, 40, BROWN, { align: "center" }),
        knock("똑똑,", 478, 1190, 200, { align: "right" }),
        knock("기린!", 514, 1190, 200),
        slot("dates", 70, 1348, 96, BROWN, { weight: 900 }),
        slot("place", 930, 1305, 36, BROWN, { align: "right" }),
        slot("church", 930, 1348, 36, BROWN, { align: "right" }),
      ],
    },
    wide: {
      bannerY: 0.06,
      card: [
        slot("event", 110, 150, 52, BROWN),
        knock("똑똑,", 100, 470, 340, { rotate: -4 }),
        knock("기린!", 170, 780, 330, { rotate: -4 }),
        slot("dates", 100, 932, 116, BROWN, { weight: 900 }),
        slot("place", 860, 150, 52, BROWN),
      ],
      tag: [knock("똑똑,", 80, 360, 300, { rotate: -4 }), knock("기린!", 80, 680, 285, { rotate: -4 })],
      banner: [
        knock("똑똑, 기린!", 2766, 630, 600, { align: "center" }),
        slot("event", 1386, 870, 115, BROWN),
        slot("dates", 2777, 870, 170, BROWN, { weight: 900 }),
        slot("place", 4146, 870, 115, BROWN, { align: "right" }),
      ],
    },
  },
  {
    title: "첫 소리",
    portrait: soundPortrait,
    landscape: soundLandscape,
    banner: soundBanner,
    sign: soundSign,
    cover: null,
    letters: {
      font: "hahm",
      palette: { paper: "#f7efe1", ink: "#132019", color: "#c8622f", onArt: SAND },
      poster: [
        sound("첫", 142, 250, 172),
        sound("소", 142, 488, 172),
        sound("리", 142, 668, 172),
        slot("dates", 247, 1208, 80, GLOW),
        slot("days", 247, 1256, 32, SAND, { weight: 400 }),
        slot("event", 247, 1312, 32, SAND),
        slot("place", 247, 1354, 32, SAND, { weight: 400 }),
      ],
    },
    wide: {
      bannerY: 0.4,
      card: [
        sound("첫", 981, 310, 240),
        sound("소", 981, 610, 240),
        sound("리", 981, 850, 240),
        slot("dates", 100, 680, 110, GLOW),
        slot("event", 100, 790, 52, SAND),
        slot("place", 100, 860, 52, SAND, { weight: 400 }),
      ],
      tag: [sound("첫", 743, 310, 240), sound("소", 743, 610, 240), sound("리", 743, 850, 240)],
      banner: [
        slot("title", 250, 695, 540, SAND, { text: "첫 소리", font: "hahm" }),
        slot("event", 3716, 235, 130, SAND),
        slot("dates", 3716, 615, 320, GLOW, { weight: 900 }),
        slot("days", 4474, 615, 115, SAND, { weight: 400 }),
        slot("place", 3716, 865, 130, SAND, { weight: 400 }),
      ],
    },
  },
];
