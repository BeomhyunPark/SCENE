import { useId, type ReactNode } from "react";
import type { ArtKey } from "./template";

/**
 * 표지 배경 그림 (DEC-187). 사진이 아니라 앱이 그리는 벡터라 인쇄해도 깨지지 않고, 색 하나에서 하늘·산·잎 색을 모두 만들어
 * 색을 바꾸면 그림 전체가 같이 바뀐다. 모두 A4 가로(297×210)에 꽉 차게 그린다.
 */
export function SignArt({ art, color }: { art: ArtKey; color: string }) {
  const id = useId().replace(/:/g, "");
  const Scene = SCENES[art];
  return (
    <svg viewBox="0 0 297 210" width="100%" height="100%" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style={{ display: "block" }}>
      <Scene id={id} color={color} />
    </svg>
  );
}

type Scene = (props: { id: string; color: string }) => ReactNode;

/** 색의 색상(hue)만 이어받아 정한 밝기와 채도로 다시 만든다. 무채색을 고르면 그림도 무채색이다. */
export function tone(color: string, lightness: number, chroma: number, turn = 0): string {
  const [l, a, b] = toLab(color);
  const grey = Math.hypot(a, b) < 0.02 || l > 0.98;
  const hue = Math.atan2(b, a) + (turn * Math.PI) / 180;
  const c = grey ? 0 : chroma;
  return fromLab(lightness, c * Math.cos(hue), c * Math.sin(hue));
}

function toLab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const L = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const M = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const S = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * L + 0.793617785 * M - 0.0040720468 * S, 1.9779984951 * L - 2.428592205 * M + 0.4505937099 * S, 0.0259040371 * L + 0.7827717662 * M - 0.808675766 * S];
}

function fromLab(l: number, a: number, b: number): string {
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return `#${[4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S]
    .map((v) => {
      const x = Math.min(1, Math.max(0, v));
      const s = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      return Math.round(s * 255).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

/** 같은 그림이 언제나 같은 모양으로 나오게 하는 고정된 난수. */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
const n = (value: number) => Math.round(value * 100) / 100;

/** 봉우리 몇 개를 잇는 산등성이. `rough`가 클수록 바위산이 된다. */
function ridge(points: [number, number][], seed: number, rough: number): string {
  const rnd = random(seed);
  let line = points;
  for (let step = 0; step < 5; step += 1) {
    const k = rough / 1.9 ** step;
    line = line.flatMap(([x, y], i) => {
      const next = line[i + 1];
      return next ? [[x, y] as [number, number], [(x + next[0]) / 2, (y + next[1]) / 2 + (rnd() - 0.5) * k] as [number, number]] : [[x, y] as [number, number]];
    });
  }
  return `M-2 212L${line.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}L299 212Z`;
}

function pine(x: number, base: number, h: number, seed: number): string {
  const rnd = random(seed);
  const w = h * 0.36;
  const tiers = 7;
  const right: string[] = [];
  const left: string[] = [];
  for (let i = 1; i <= tiers; i += 1) {
    const y = base - h + (h * 0.93 * i) / tiers;
    const half = (w / 2) * (i / tiers) ** 0.85;
    right.push(`L${n(x + half * (0.86 + rnd() * 0.28))} ${n(y)}L${n(x + half * 0.42)} ${n(y - h * 0.018)}`);
    left.unshift(`L${n(x - half * 0.42)} ${n(y - h * 0.018)}L${n(x - half * (0.86 + rnd() * 0.28))} ${n(y)}`);
  }
  return `M${n(x)} ${n(base - h)}${right.join("")}L${n(x + h * 0.018)} ${n(base - h * 0.07)}V${n(base + 3)}H${n(x - h * 0.018)}V${n(base - h * 0.07)}${left.join("")}Z`;
}

const Sunrise: Scene = ({ id, color }) => {
  const t = (l: number, c: number, turn = 0) => tone(color, l, c, turn);
  return (
    <>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t(0.93, 0.035)} />
          <stop offset="0.34" stopColor="#fdeedd" />
          <stop offset="0.62" stopColor="#ffd2a6" />
        </linearGradient>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#fff3d9" />
          <stop offset="0.36" stopColor="#ffe0ae" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffd2a6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}u`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb457" />
          <stop offset="1" stopColor="#ff7a50" />
        </linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t(0.36, 0.075)} />
          <stop offset="1" stopColor={t(0.24, 0.055)} />
        </linearGradient>
        {[0, 1, 2].map((i) => (
          <linearGradient key={i} id={`${id}m${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={t(0.8 - i * 0.135, 0.05 + i * 0.012)} />
            <stop offset="0.75" stopColor={t(0.9 - i * 0.13, 0.04 + i * 0.01)} />
          </linearGradient>
        ))}
      </defs>
      <rect width="297" height="210" fill={`url(#${id}s)`} />
      <circle cx="226" cy="96" r="92" fill={`url(#${id}g)`} />
      <circle cx="226" cy="96" r="27" fill={`url(#${id}u)`} />
      <path d={ridge([[-2, 104], [28, 92], [66, 108], [104, 90], [150, 112], [196, 94], [248, 110], [299, 88]], 11, 13)} fill={`url(#${id}m0)`} />
      <path d={ridge([[-2, 112], [44, 116], [92, 104], [134, 122], [184, 108], [226, 120], [268, 102], [299, 112]], 29, 12)} fill={`url(#${id}m1)`} />
      <path d={ridge([[-2, 116], [38, 126], [84, 122], [128, 131], [178, 124], [232, 130], [270, 120], [299, 116]], 7, 8)} fill={`url(#${id}m2)`} />
      <path d="M-2 212V131C40 124 76 139 130 138S236 128 299 134V212Z" fill={`url(#${id}f)`} />
      <path
        fill={t(0.36, 0.075)}
        d={[[5, 133, 28, 3], [15, 134, 40, 5], [27, 134, 31, 9], [38, 136, 21, 13], [48, 137, 15, 17], [243, 135, 14, 19], [252, 135, 22, 23], [263, 135, 34, 27], [276, 135, 44, 31], [288, 136, 32, 37], [296, 136, 24, 41]].map(([x, y, h, s]) => pine(x, y, h, s)).join("")}
      />
      <path fill="none" stroke={t(0.45, 0.06)} strokeWidth="0.7" strokeLinecap="round" d="M96 62q3-3 5.4-.2q2.6-2.6 5.4.2M112 70q2.2-2.2 4-.1q2-2 4 .1M104 77q1.8-1.7 3.2-.1q1.6-1.6 3.2.1" />
    </>
  );
};

const Night: Scene = ({ id, color }) => {
  const t = (l: number, c: number, turn = 0) => tone(color, l, c, turn);
  const rnd = random(77);
  const stars = Array.from({ length: 150 }, () => ({ x: rnd() * 297, y: rnd() ** 1.3 * 158, r: 0.16 + rnd() ** 4 * 0.75, o: 0.35 + rnd() * 0.65 }));
  const tent = (x: number, y: number, k: number) => (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <ellipse cx="0" cy="1" rx="34" ry="7" fill={`url(#${id}h)`} />
      <path d="M-21 0 0-22 21 0Z" fill={`url(#${id}t)`} />
      <path d="M0-22 21 0H9Z" fill="#e0752f" opacity="0.55" />
      <path d="M-5.5 0 0-15 5.5 0Z" fill="#fff6d6" />
      <path d="M-21.6.6 1.4-23.6M21.6.6-1.4-23.6" stroke={t(0.2, 0.05)} strokeWidth="0.8" strokeLinecap="round" />
    </g>
  );
  return (
    <>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t(0.2, 0.06, 14)} />
          <stop offset="0.45" stopColor={t(0.29, 0.085, 6)} />
          <stop offset="0.8" stopColor={t(0.46, 0.1)} />
        </linearGradient>
        <radialGradient id={`${id}m`}>
          <stop offset="0" stopColor="#fff4d2" stopOpacity="0.5" />
          <stop offset="0.3" stopColor="#fff0c4" stopOpacity="0.2" />
          <stop offset="1" stopColor="#fff0c4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}h`}>
          <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.8" />
          <stop offset="1" stopColor="#ffb14a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f59a3e" />
          <stop offset="1" stopColor="#ffd27a" />
        </linearGradient>
      </defs>
      <rect width="297" height="210" fill={`url(#${id}s)`} />
      <path d="M-10 120C60 96 90 40 170 18S290-14 320-20V34C240 40 200 64 150 104S40 150-10 160Z" fill={t(0.72, 0.09, -8)} opacity="0.1" />
      <path d="M-10 134C70 104 100 58 180 30S290 2 320-6V14C250 24 200 46 150 84S50 134-10 146Z" fill={t(0.85, 0.07, -16)} opacity="0.09" />
      {stars.map((s, i) => (
        <circle key={i} cx={n(s.x)} cy={n(s.y)} r={n(s.r)} fill="#fffbe9" opacity={n(s.o)} />
      ))}
      {[[38, 30, 2.6], [92, 16, 1.7], [205, 60, 2], [18, 96, 1.6], [282, 92, 2.2]].map(([x, y, r]) => (
        <path key={x} d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`} fill="#fffbe9" />
      ))}
      <circle cx="258" cy="34" r="48" fill={`url(#${id}m)`} />
      <path d="M264 19.5A16 16 0 1 0 272.5 43A13 13 0 0 1 264 19.5Z" fill="#fff1c9" />
      <path d={ridge([[-2, 160], [40, 146], [84, 164], [130, 148], [176, 166], [222, 146], [262, 160], [299, 144]], 41, 14)} fill={t(0.36, 0.08)} />
      <path d={ridge([[-2, 172], [60, 166], [120, 176], [190, 166], [250, 174], [299, 162]], 53, 7)} fill={t(0.27, 0.065)} />
      <path
        fill={t(0.17, 0.045)}
        d={`M-2 212V188C60 180 110 192 160 188S250 182 299 186V212Z${[[4, 192, 48, 3], [15, 192, 62, 5], [28, 192, 44, 9], [40, 192, 30, 13], [50, 191, 20, 17], [246, 189, 22, 19], [257, 189, 36, 23], [269, 189, 54, 27], [282, 189, 66, 31], [294, 190, 50, 37]].map(([x, y, h, s]) => pine(x, y, h, s)).join("")}`}
      />
      {tent(112, 190, 0.78)}
      {tent(190, 189, 0.62)}
      <ellipse cx="152" cy="193" rx="15" ry="5" fill={`url(#${id}h)`} />
      <path d="M152 180C157 185 156.6 190.5 152 192.6C147.4 190.5 147 186 150 184C150.2 186 151.2 186.6 151.6 186.4C152.4 184.6 151.4 182.6 152 180Z" fill="#ffb347" />
      <path d="M152.3 186.5C154.4 188.7 154 191.4 152 192.5C150 191.5 149.8 189.6 151 188.5C151.6 189.2 152.3 188 152.3 186.5Z" fill="#fff0b8" />
      <path d="M146 194 158 191.4M146 191.4 158 194" stroke="#6b3a1e" strokeWidth="1.5" strokeLinecap="round" />
    </>
  );
};

/** 줄기 하나와 양쪽 잎. 잎은 끝으로 갈수록 작아진다. */
function sprig(length: number, count: number, size: number, slim: number, bend: number) {
  const at = (k: number): [number, number, number] => [length * k, bend * Math.sin(k * Math.PI * 0.8), Math.atan2(bend * 0.8 * Math.PI * Math.cos(k * Math.PI * 0.8), length)];
  const leaves = Array.from({ length: count * 2 + 1 }, (_, i) => {
    if (i === count * 2) {
      const [x, y, turn] = at(1);
      return { x, y, turn: (turn * 180) / Math.PI, k: 0.62, side: i };
    }
    const k = 0.1 + (0.84 * (i + 0.4)) / (count * 2);
    const [x, y, turn] = at(k);
    return { x, y, turn: (turn * 180) / Math.PI + (i % 2 ? 48 : -48), k: 1 - Math.abs(k - 0.36) * 0.75, side: i };
  });
  const stem = Array.from({ length: 13 }, (_, i) => at(i / 12)).map(([x, y]) => `${n(x)} ${n(y)}`).join("L");
  const leaf = (k: number) => {
    const w = size * k;
    const h = size * slim * k;
    return { shape: `M0 0C${n(w * 0.28)} ${n(-h)} ${n(w * 0.75)} ${n(-h * 0.85)} ${n(w)} 0C${n(w * 0.75)} ${n(h * 0.85)} ${n(w * 0.28)} ${n(h)} 0 0Z`, half: `M0 0C${n(w * 0.28)} ${n(h)} ${n(w * 0.75)} ${n(h * 0.85)} ${n(w)} 0Z`, rib: `M0 0H${n(w * 0.86)}` };
  };
  return { stem: `M${stem}`, leaves: leaves.map((l) => ({ ...l, ...leaf(l.k) })) };
}

const Leaf: Scene = ({ color }) => {
  const t = (l: number, c: number, turn = 0) => tone(color, l, c, turn);
  const branch = (x: number, y: number, turn: number, s: ReturnType<typeof sprig>, face: string, shade: string, rib: string, key: number) => (
    <g key={key} transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d={s.stem} fill="none" stroke={shade} strokeWidth="0.9" strokeLinecap="round" />
      {s.leaves.map((l) => (
        <g key={l.side} transform={`translate(${n(l.x)} ${n(l.y)}) rotate(${n(l.turn)})`}>
          <path d={l.shape} fill={face} />
          <path d={l.half} fill={shade} />
          <path d={l.rib} stroke={rib} strokeWidth="0.3" />
        </g>
      ))}
    </g>
  );
  const big = sprig(92, 6, 25, 0.27, 12);
  const wide = sprig(78, 5, 24, 0.4, -9);
  const thin = sprig(84, 9, 13, 0.24, 8);
  const berries = (points: [number, number, number][]) =>
    points.map(([x, y, r]) => (
      <g key={`${x}`}>
        <circle cx={x} cy={y} r={r} fill="#e8825a" />
        <circle cx={x - r * 0.3} cy={y - r * 0.32} r={r * 0.28} fill="#ffd9c2" />
      </g>
    ));
  const corner = (
    <>
      {branch(-6, 74, -58, thin, t(0.82, 0.05, -10), t(0.77, 0.06, -10), t(0.9, 0.03), 1)}
      {branch(70, -8, 148, thin, t(0.82, 0.05, -10), t(0.77, 0.06, -10), t(0.9, 0.03), 2)}
      {branch(-10, 40, -22, wide, t(0.66, 0.075, 8), t(0.59, 0.08, 8), t(0.8, 0.05), 3)}
      {branch(-8, -6, 58, big, t(0.47, 0.08), t(0.39, 0.075), t(0.66, 0.06), 4)}
      {branch(-6, -8, 14, big, t(0.52, 0.085, 4), t(0.44, 0.08, 4), t(0.7, 0.06), 5)}
      {berries([[22, 47, 2.3], [27.5, 50.5, 1.8], [21, 53, 1.6], [66, 24, 2.1], [71, 27.5, 1.6]])}
    </>
  );
  return (
    <>
      <rect width="297" height="210" fill="#fdf9f0" />
      <rect x="12" y="12" width="273" height="186" fill="none" stroke={t(0.6, 0.07)} strokeWidth="0.6" />
      <rect x="14.5" y="14.5" width="268" height="181" fill="none" stroke={t(0.6, 0.07)} strokeWidth="0.25" />
      {corner}
      <g transform="rotate(180 148.5 105)">{corner}</g>
    </>
  );
};

const Rainbow: Scene = ({ id, color }) => {
  const t = (l: number, c: number, turn = 0) => tone(color, l, c, turn);
  const cloud = "M0 0C-7 0-11-5-9.5-10.5C-8-16-2-17.5 2-15.5C4-22 12-25 18.5-21C22-26.5 32-26 35-19C41-21 48-16.5 47-9.5C46.5-4 42 0 36 0Z";
  const face = (x: number, y: number, k: number, ink: string) => (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <circle cx="-4.5" cy="0" r="1.1" fill={ink} />
      <circle cx="4.5" cy="0" r="1.1" fill={ink} />
      <path d="M-2.4 2.2Q0 4.8 2.4 2.2" fill="none" stroke={ink} strokeWidth="0.9" strokeLinecap="round" />
      <ellipse cx="-7.4" cy="2.4" rx="1.9" ry="1.2" fill="#ff9d8a" opacity="0.75" />
      <ellipse cx="7.4" cy="2.4" rx="1.9" ry="1.2" fill="#ff9d8a" opacity="0.75" />
    </g>
  );
  const balloon = (x: number, y: number, k: number, a: string, b: string) => (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <path d="M-4.5 14-3 20M4.5 14 3 20" stroke="#8a5a3c" strokeWidth="0.5" />
      <path d="M0-14C10-14 14.5-6 13-1C11.5 6 6 10.5 4.5 14H-4.5C-6 10.5-11.5 6-13-1C-14.5-6-10-14 0-14Z" fill={a} />
      <path d="M0-14C5-14 7.2-6 6.5-1C6 6 3 10.5 2.2 14H-2.2C-3 10.5-6 6-6.5-1C-7.2-6-5-14 0-14Z" fill={b} />
      <rect x="-3.5" y="20" width="7" height="5" rx="1.2" fill="#b9794f" />
    </g>
  );
  const bands = ["#ff7f6e", "#ffb05c", "#ffdc6b", "#8fd68a", "#74c4ec", "#a796ea"];
  return (
    <>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t(0.8, 0.085)} />
          <stop offset="1" stopColor={t(0.95, 0.03)} />
        </linearGradient>
      </defs>
      <rect width="297" height="210" fill={`url(#${id}s)`} />
      {bands.map((fill, i) => (
        <circle key={fill} cx="148.5" cy="160" r={150 - i * 8} fill={fill} />
      ))}
      <circle cx="148.5" cy="160" r="102" fill={t(0.9, 0.05)} />
      <g transform="translate(262 34)">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M-2.8-20.5 0-27.5 2.8-20.5Z" fill="#ffc53d" stroke="#ffc53d" strokeWidth="1.4" strokeLinejoin="round" transform={`rotate(${i * 30})`} />
        ))}
        <circle r="17" fill="#ffd45e" />
        {face(0, -1, 1.15, "#7a4a12")}
      </g>
      {balloon(30, 42, 1.15, "#ff8f7d", "#fff1e0")}
      <path d={cloud} transform="translate(64 26) scale(.62)" fill="#fff" opacity="0.92" />
      <path d={cloud} transform="translate(200 20) scale(.44)" fill="#fff" opacity="0.92" />
      <path
        d="M34 186C14 188 4 172 10 157C-3 146 2 124 19 120C14 98 32 80 53 86C60 62 92 52 112 65C130 47 166 46 184 64C206 52 238 62 244 86C266 80 284 98 278 120C296 126 300 148 286 158C292 174 280 189 262 186C250 199 226 200 213 191C199 203 172 203 159 193C145 204 118 203 105 192C91 201 66 200 55 190C48 193 40 192 34 186Z"
        fill="#fff"
      />
      <path d="M-2 212V200C30 188 60 206 100 199S180 194 214 201S270 192 299 200V212Z" fill="#8fd08a" />
      <path d="M-2 212V206C40 198 90 210 140 206S250 200 299 206V212Z" fill="#6fbb77" />
      {[[24, 201, "#ff8f7d"], [58, 204, "#ffd45e"], [120, 204.5, "#fff"], [176, 203, "#ff8f7d"], [232, 204, "#ffd45e"], [276, 202, "#fff"]].map(([x, y, fill]) => (
        <g key={String(x)} transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((r) => (
            <ellipse key={r} cx="0" cy="-1.7" rx="1.1" ry="1.6" fill={String(fill)} transform={`rotate(${r})`} />
          ))}
          <circle r="0.9" fill="#e58a2c" />
        </g>
      ))}
    </>
  );
};

/** 잉크를 아끼는 흑백: 겹친 가는 선만으로 산을 그린다. 뒤의 선은 앞의 산에 가린다. */
const Ridge: Scene = ({ color }) => {
  const rnd = random(2027);
  const rows = 26;
  const peaks = Array.from({ length: 9 }, () => ({ x: 20 + rnd() * 257, w: 10 + rnd() * 17, row: rnd() * rows, h: 0.5 + rnd() * 0.5 }));
  return (
    <>
      <rect width="297" height="210" fill="#fff" />
      {Array.from({ length: rows }, (_, row) => {
        const base = 146 + (row * 66) / rows;
        const points: string[] = [];
        for (let x = -2; x <= 299; x += 1.5) {
          let y = 0;
          for (const p of peaks) y += p.h * 30 * Math.exp(-(((x - p.x) / p.w) ** 2) - ((row - p.row) / 5.5) ** 2);
          y += Math.sin(x * 0.21 + row * 1.7) * 0.35 + Math.sin(x * 0.47 + row * 2.9) * 0.25 + (rnd() - 0.5) * Math.min(1.2, 0.15 + y * 0.055);
          points.push(`${n(x)} ${n(base - y)}`);
        }
        return <path key={row} d={`M-4 214L${points.join("L")}L301 214Z`} fill="#fff" stroke={color} strokeWidth={0.35 + (row / rows) * 0.3} strokeLinejoin="round" />;
      })}
    </>
  );
};

const SCENES: Record<ArtKey, Scene> = { sunrise: Sunrise, night: Night, leaf: Leaf, rainbow: Rainbow, ridge: Ridge };
