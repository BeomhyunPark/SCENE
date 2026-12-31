/**
 * CMYK JPEG을 줄 단위로 만든다. 캔버스는 RGB JPEG밖에 못 만들고, 인쇄소는 CMYK를 받는다. 현수막 한 장이 7천만 점이라 통째로 들고 있지
 * 않게 여덟 줄씩 넣는다. 색은 줄이지 않고(4:4:4:4) 네 색에 같은 표를 쓴다.
 */
const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38,
  31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];
const QUANT = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64,
  78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const DC_COUNT = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_VALUE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_COUNT = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_VALUE = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24,
  0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53,
  0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93,
  0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9,
  0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];
const STEP = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];

function codes(count: number[], value: number[]) {
  const [bits, size] = [new Uint16Array(256), new Uint8Array(256)];
  let [code, k] = [0, 0];
  for (let length = 1; length <= 16; length++) {
    for (let i = 0; i < count[length - 1]; i++, k++) {
      bits[value[k]] = code++;
      size[value[k]] = length;
    }
    code <<= 1;
  }
  return { bits, size };
}

export type JpegWriter = { /** 여덟 줄(마지막은 덜 될 수 있다)의 CMYK. */ rows: (cmyk: Uint8Array, count: number) => void; end: () => Uint8Array[] };

export function cmykJpeg(width: number, height: number, quality: number): JpegWriter {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2;
  const quant = QUANT.map((value) => Math.min(255, Math.max(1, Math.floor((value * scale + 50) / 100))));
  const divide = new Float32Array(64);
  for (let i = 0; i < 64; i++) divide[i] = 1 / (quant[i] * STEP[i >> 3] * STEP[i & 7] * 8);
  const [dc, ac] = [codes(DC_COUNT, DC_VALUE), codes(AC_COUNT, AC_VALUE)];

  const done: Uint8Array[] = [];
  let page = new Uint8Array(1 << 20);
  let used = 0;
  const byte = (value: number) => {
    if (used === page.length) {
      done.push(page);
      page = new Uint8Array(1 << 20);
      used = 0;
    }
    page[used++] = value;
  };
  const word = (value: number) => (byte(value >> 8), byte(value & 255));
  let [held, room] = [0, 24];
  const put = (value: number, size: number) => {
    room -= size;
    held |= value << room;
    while (room <= 16) {
      const next = (held >> 16) & 255;
      byte(next);
      if (next === 255) byte(0);
      held = (held << 8) & 0xffffff;
      room += 8;
    }
  };

  word(0xffd8);
  word(0xffdb);
  word(67);
  byte(0);
  for (const i of ZIGZAG) byte(quant[i]);
  word(0xffc0);
  word(20);
  byte(8);
  word(height);
  word(width);
  byte(4);
  for (let c = 1; c <= 4; c++) [c, 0x11, 0].forEach(byte);
  for (const [kind, count, value] of [[0, DC_COUNT, DC_VALUE], [0x10, AC_COUNT, AC_VALUE]] as [number, number[], number[]][]) {
    word(0xffc4);
    word(19 + value.length);
    byte(kind);
    for (const one of [...count, ...value]) byte(one);
  }
  word(0xffda);
  word(14);
  byte(4);
  for (let c = 1; c <= 4; c++) [c, 0].forEach(byte);
  for (const one of [0, 63, 0]) byte(one);

  const block = new Float32Array(64);
  const level = new Int32Array(64);
  const before = [0, 0, 0, 0];
  const sized = (value: number) => 32 - Math.clz32(value < 0 ? -value : value);

  const code = (c: number, same: boolean) => {
    if (same) {
      // 한 색뿐인 칸은 셈할 것이 없다. 현수막은 절반 넘게 이렇다.
      level.fill(0);
      level[0] = Math.round(block[0] * 64 * divide[0]);
    } else {
      forward(block);
      for (let k = 0; k < 64; k++) level[k] = Math.round(block[ZIGZAG[k]] * divide[ZIGZAG[k]]);
    }
    const step = level[0] - before[c];
    before[c] = level[0];
    const size = sized(step);
    put(dc.bits[size], dc.size[size]);
    if (size) put(step < 0 ? step + (1 << size) - 1 : step, size);
    let last = 63;
    while (last > 0 && level[last] === 0) last--;
    let zeros = 0;
    for (let k = 1; k <= last; k++) {
      const value = level[k];
      if (value === 0) {
        zeros++;
        continue;
      }
      for (; zeros > 15; zeros -= 16) put(ac.bits[0xf0], ac.size[0xf0]);
      const length = sized(value);
      const symbol = (zeros << 4) | length;
      put(ac.bits[symbol], ac.size[symbol]);
      put(value < 0 ? value + (1 << length) - 1 : value, length);
      zeros = 0;
    }
    if (last < 63) put(ac.bits[0], ac.size[0]);
  };

  return {
    rows(cmyk, count) {
      for (let top = 0; top < count; top += 8)
        for (let left = 0; left < width; left += 8)
          for (let c = 0; c < 4; c++) {
            let same = true;
            const first = cmyk[(top * width + left) * 4 + c];
            for (let y = 0; y < 8; y++) {
              const row = Math.min(top + y, count - 1) * width;
              for (let x = 0; x < 8; x++) {
                const value = cmyk[(row + Math.min(left + x, width - 1)) * 4 + c];
                if (value !== first) same = false;
                block[y * 8 + x] = value - 128;
              }
            }
            code(c, same);
          }
    },
    end() {
      if (room < 24) put((1 << (room - 16)) - 1, room - 16);
      word(0xffd9);
      return [...done, page.slice(0, used)];
    },
  };
}

/** AAN 방식의 빠른 DCT. 남는 배수는 양자화 표에 미리 넣어 둔다. */
function forward(d: Float32Array) {
  for (let pass = 0; pass < 2; pass++) {
    const [step, next] = pass === 0 ? [1, 8] : [8, 1];
    for (let i = 0, o = 0; i < 8; i++, o += next) {
      const [a0, a7] = [d[o] + d[o + 7 * step], d[o] - d[o + 7 * step]];
      const [a1, a6] = [d[o + step] + d[o + 6 * step], d[o + step] - d[o + 6 * step]];
      const [a2, a5] = [d[o + 2 * step] + d[o + 5 * step], d[o + 2 * step] - d[o + 5 * step]];
      const [a3, a4] = [d[o + 3 * step] + d[o + 4 * step], d[o + 3 * step] - d[o + 4 * step]];
      const [b0, b3, b1, b2] = [a0 + a3, a0 - a3, a1 + a2, a1 - a2];
      d[o] = b0 + b1;
      d[o + 4 * step] = b0 - b1;
      const z1 = (b2 + b3) * 0.707106781;
      d[o + 2 * step] = b3 + z1;
      d[o + 6 * step] = b3 - z1;
      const [c0, c1, c2] = [a4 + a5, a5 + a6, a6 + a7];
      const z5 = (c0 - c2) * 0.382683433;
      const z2 = 0.5411961 * c0 + z5;
      const z4 = 1.306562965 * c2 + z5;
      const z3 = c1 * 0.707106781;
      const [e, f] = [a7 + z3, a7 - z3];
      d[o + 5 * step] = f + z2;
      d[o + 3 * step] = f - z2;
      d[o + step] = e + z4;
      d[o + 7 * step] = e - z4;
    }
  }
}
