/**
 * 긴 글을 포스터의 줄로 나눈다 (DEC-190). 폭만 보고 나누면 "제42회 / 겨울 수련회"처럼 뜻이 끊겨 문단처럼 보이므로, 사람이 끊어 읽는
 * 데서 나눈다.
 */
export const LINES_MAX = 3;

/** 말씀의 "(요 13:34)"와 따옴표 안의 짧은 말은 한 덩이다. */
const WORD = /\([^)]{1,20}\)|[“‘"'][^”’"']{1,16}[”’"']|[^\s(]+|\S/g;
/** 앞의 것이 여기서 끝난다: 누가 여는지, 건물 이름, 말씀의 한 마디. */
const ENDS = /(주최|주관|후원|노회|연합회|총회|장로회|감리회|침례회|성결회)$|[,·:]$/;
const VENUE = /(수련원|수양관|기도원|연수원|회관|센터|교회|성전|캠퍼스|캠프|리조트|호텔|콘도|펜션|대학교|학교|공원|극장)$/;
const PAUSE = /(라|니|요|고|며|면|서|은|는|로다|리라)$/;
/** 뒤의 말과 붙여 읽는다. */
const HOLDS = /^(제?\d+\S{0,2}|및|와|과|또는|그리고)$|(의|한)$/;

function price(before: string, after: string): number {
  if (HOLDS.test(before) || /^(주최|주관|후원)$/.test(after)) return 0.3;
  if (/^[“‘"'(]/.test(after)) return -0.3;
  if (ENDS.test(before)) return /(주최|주관|후원)$/.test(before) ? -0.4 : -0.2;
  if (VENUE.test(before)) return -0.3;
  if (/^(및|와|과)$/.test(after)) return -0.05;
  return PAUSE.test(before) ? -0.1 : 0;
}

/** `limit` 안에 드는 줄들. 안 되면 가장 짧게 나눈 것을 주고, 줄이는 것은 부른 쪽이 한다. `wide`는 글의 폭. */
export function breakLines(text: string, limit: number, wide: (text: string) => number): string[] {
  if (wide(text) <= limit) return [text];
  const words = text.match(WORD) ?? [text];
  const whole = wide(text);
  let best = { lines: [text], over: whole / limit, cost: Infinity };
  const look = (from: number, left: number, lines: string[], cost: number) => {
    if (left === 1) {
      const all = [...lines, words.slice(from).join(" ")];
      const widths = all.map(wide);
      const longest = Math.max(...widths);
      const over = Math.max(1, longest / limit);
      // 줄이 고르고, 줄 수가 적은 것.
      const total = cost + (longest * all.length) / whole + all.length * 0.3 + (Math.min(...widths) < longest * 0.3 ? 0.15 : 0);
      if (over < best.over - 0.001 || (over <= best.over + 0.001 && total < best.cost)) best = { lines: all, over, cost: total };
      return;
    }
    for (let to = from + 1; to <= words.length - left + 1; to++) look(to, left - 1, [...lines, words.slice(from, to).join(" ")], cost + price(words[to - 1], words[to]));
  };
  for (let count = 2; count <= Math.min(LINES_MAX, words.length); count++) look(0, count, [], 0);
  return best.lines;
}

/** 붙여 읽을 말을 끊은 곳의 수. */
export const broken = (lines: string[]) => lines.slice(1).filter((line, i) => price(lines[i].split(" ").at(-1)!, line.split(" ")[0]) > 0).length;

const bare = (text: string) => text.replace(/\s+/g, "");

/** 글자 자리에 적힌 줄바꿈. 행사 정보가 그 뒤에 바뀌었으면 쓰지 않는다. */
export function writtenLines(written: string, text: string): string[] | null {
  const lines = written.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length > 0 && lines.length <= LINES_MAX && bare(written) === bare(text) ? lines : null;
}
