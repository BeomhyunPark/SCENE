import type { MaskBox } from "../schedulePastePhotos";

/**
 * Finds the people in a plan on this device (DEC-191), so that only `[이름1]` and `[연락처1]` ever leave
 * it, and puts them back into what comes back. A word too many covered costs nothing, since it is put
 * back too; a name the rules miss is for the operator to cover, who sees every page first.
 */
export type CharBox = { x0: number; y0: number; x1: number; y1: number };

/** One line of a plan. `boxes` has one for each character of `text`, or is empty for pasted text. */
export type PlanLine = { text: string; boxes: CharBox[] };

/** What is covered: the first name is 이름1, the first contact 연락처1. Only ever added to. */
export type PlanLabels = { names: readonly string[]; contacts: readonly string[] };

export const NO_LABELS: PlanLabels = { names: [], contacts: [] };

export type Covered = { from: number; to: number; label: string };

/** Between two cells of a table row; see {@link PlanLine}. */
export const CELL = "\t";

const SURNAME = "[김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국]";
const TITLE =
  "(?:(?:담임|원로|협동|부|수석)\\s?)?(?:목사|전도사|강도사|선교사|사모|집사|권사|장로|간사|선생|교사|형제|자매|팀장|부장|총무|회계|서기|회장|단장|학생|청년|성도)";
const ROLE = "담당자|담당|총괄|책임자|책임|강사|인도자|인도|설교자|설교|사회자|사회|기도자|기도|작성자|작성|이름|성명|문의|연락|대표|반주자|반주|조장|리더";

const NAME_THEN_TITLE = new RegExp(`(?<![가-힣])(${SURNAME}[가-힣]{1,3}?|${SURNAME} [가-힣] [가-힣])\\s?(?=${TITLE})`, "g");
/** "담당: 김하늘, 이도윤 집사". */
const ROLE_THEN_LIST = new RegExp(`(?<![가-힣])(?:${ROLE})\\s*[:：]\\s*([^\\t]+)`, "g");
/** "강사 서강민": without a colon only a name of three, as "강사 소개" is none. */
const ROLE_THEN_NAME = new RegExp(`(?<![가-힣])(?:${ROLE})\\s+(${SURNAME}[가-힣]{2})(?![가-힣])`, "g");
/** A head of a column: "담당", "이 름", "담당(연락처)". */
const COLUMN = new RegExp(`^(?:${ROLE})(?:[(/·,].*)?$`);
const WORD = /[가-힣]+/g;

/** Words that begin like a name and are none. */
const NOT_NAMES = new Set(
  (
    "안수 서리 원로 전임 신임 남자 여자 주일 유년 유치 유아 소년 고등 장년 성인 지역 방송 전체 전원 전부 현장 진행 모두 모든 우리 하나 조별 반별 이번 이후 이전 이상 이하 " +
    "선생 선생님 선교사 전도사 강도사 장로 장로님 강사 강사님 인도자 조장 지도자 신청자 신청서 연락처 전화 전화번호 주소 소속 성명 성별 서명 인원 장소 주제 시간 " +
    "예배 찬양 기도 기도회 안내 이동 정리 정산 주차 차량 홍보 방역 구입 구매 임대 신청 접수 진행자 진행팀 안전 정하기 지원 지출 회의 성경 성찬 성가대 유아실 " +
    "함께 선택 우선 최종 최대 최소 최초 조직 구성 문의 주관 주최 신규 정원 정도 이용 유의 배정 배치 설치 지도 연령 변경 고려 국내 인쇄 신앙 서류 서울 경기 " +
    "강원 인천 전남 전북 제주 제작 제출 제공 마무리 마지막 오전 오후 하루 하차 나눔 나이 방문 방법 위치 기간 기본 조율 안내문 주문 여행자 참석자 " +
    "기한 기일 추진 추진일 장비 비고 구분 금액 방식 이름 성함 교통 명단 현황 수량 주방 정비 임원 구역 조회 전도 선교 심방 성가 양식 도착 도보 배식 배부 조장단 " +
    "강의 강당 강의실 소강당 소그룹 연습 연합 공동 공동체 공연 공지 반주 반주자 명찰 마감 마이크 고정 노트북 우천 조리 조편성 전담 추후 선발 선착순 "
  )
    .trim()
    .split(/\s+/),
);

const CONTACT =
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|(?<![0-9])(?:\+82[- .]?)?0?1[016789][- .]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])|(?<![0-9])0[2-6][0-9]?[- .)]?[0-9]{3,4}[- .]?[0-9]{4}(?![0-9])|(?<![0-9])1[5-9][0-9]{2}[- .]?[0-9]{4}(?![0-9])|(?<![0-9-])[0-9]{2,6}-[0-9]{2,6}-[0-9]{4,8}(?:-[0-9]{1,3})?(?![0-9-])/g;
/** "1600-1730" on a timetable has the shape of a call centre's number. */
const TIME_RANGE = /^[01][0-9][0-5][0-9][- .]?(?:[01][0-9]|2[0-3])[0-5][0-9]$/;

function contactsIn(text: string): { from: number; to: number; value: string }[] {
  return [...text.matchAll(CONTACT)]
    .filter((match) => !TIME_RANGE.test(match[0]))
    .map((match) => ({ from: match.index, to: match.index + match[0].length, value: match[0] }));
}

function isName(word: string): boolean {
  return new RegExp(`^${SURNAME}[가-힣]{1,3}$`).test(word) && !NOT_NAMES.has(word) && !/(?:부|팀|하기|학교|교회)$/.test(word);
}

function namesIn(text: string): string[] {
  const found: string[] = [];
  const add = (word: string) => {
    const name = word.replace(/\s/g, "");
    if (isName(name)) found.push(name);
  };
  for (const match of text.matchAll(NAME_THEN_TITLE)) add(match[1]!);
  for (const match of text.matchAll(ROLE_THEN_LIST)) {
    // As far as the words are names, each with its title or without.
    for (const part of match[1]!.split(/\s*[,·/&、]\s*/)) {
      const word = /^[가-힣]+/.exec(part)?.[0] ?? "";
      if (!isName(word) || /[조반회]$/.test(word)) break;
      add(word);
    }
  }
  for (const match of text.matchAll(ROLE_THEN_NAME)) add(match[1]!);
  for (const { from, to } of contactsIn(text)) {
    const before = /([가-힣]{2,4})(?:\s?[가-힣]{2,4})?\s*[(:,]?\s*$/.exec(text.slice(0, from))?.[1];
    const after = /^\s*[(),]?\s*([가-힣]{3})(?![가-힣])/.exec(text.slice(to))?.[1];
    if (before && before.length === 3) add(before);
    if (after) add(after);
  }
  return found;
}

/** The names in the cells under 담당, 강사 and the like of a table. */
function namesInColumns(lines: readonly PlanLine[]): string[] {
  const found: string[] = [];
  lines.forEach((line, row) => {
    for (const heading of cellsOf(line)) {
      if (!COLUMN.test(heading.text.replace(/\s/g, ""))) continue;
      const reach = (heading.x1 - heading.x0) * 0.75;
      for (const other of lines.slice(row + 1)) {
        for (const cell of cellsOf(other)) {
          const middle = (cell.x0 + cell.x1) / 2;
          if (middle < heading.x0 - reach || middle > heading.x1 + reach) continue;
          const words = cell.text.match(WORD) ?? [];
          const names = words.filter((word) => isName(word) && !/[조반회실]$/.test(word));
          // A sentence that runs under the heading is no cell of its column.
          if (words.length <= 4 || names.length * 2 >= words.length) found.push(...names);
        }
      }
    }
  });
  return found;
}

function cellsOf({ text, boxes }: PlanLine): { text: string; x0: number; x1: number }[] {
  if (boxes.length === 0) return [];
  return [...text.matchAll(/[^\t]+/g)].flatMap((match) => {
    const cell = match[0].trim();
    if (cell === "") return [];
    const from = match.index + match[0].indexOf(cell);
    return [{ text: cell, x0: boxes[from]!.x0, x1: boxes[from + cell.length - 1]!.x1 }];
  });
}

/** `labels` with everyone new in `pages` after those already known, in the order they are read. */
export function learn(pages: readonly (readonly PlanLine[])[], labels: PlanLabels): PlanLabels {
  const names = new Set(labels.names);
  const contacts = new Set(labels.contacts);
  for (const lines of pages) {
    for (const { text } of lines) {
      namesIn(text).forEach((name) => names.add(name));
      contactsIn(text).forEach(({ value }) => contacts.add(value));
    }
    namesInColumns(lines).forEach((name) => names.add(name));
  }
  return { names: [...names], contacts: [...contacts] };
}

/** Every place in `text` where someone known is. */
export function covered(text: string, labels: PlanLabels): Covered[] {
  const out: Covered[] = [];
  for (const { from, to, value } of contactsIn(text)) {
    const at = labels.contacts.indexOf(value);
    if (at >= 0) out.push({ from, to, label: `연락처${at + 1}` });
  }
  const byLength = labels.names.map((name, at) => ({ name, label: `이름${at + 1}` })).sort((a, b) => b.name.length - a.name.length);
  for (const { name, label } of byLength) {
    // Two letters may be part of any word; three or more are the person, also with spaces between.
    const pattern = name.length > 2 ? [...name].join(" ?") : `(?<![가-힣])${name}(?![가-힣])|(?<![가-힣])${name}(?=${TITLE})`;
    for (const match of text.matchAll(new RegExp(pattern, "g"))) {
      const from = match.index;
      const to = from + match[0].length;
      if (out.every((other) => to <= other.from || from >= other.to)) out.push({ from, to, label });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Pasted text as it is sent. */
export function coverText(text: string, labels: PlanLabels): string {
  let out = "";
  let at = 0;
  for (const { from, to, label } of covered(text, labels)) {
    out += `${text.slice(at, from)}[${label}]`;
    at = to;
  }
  return out + text.slice(at);
}

/** The black boxes over a page's people, a little larger than their letters. */
export function coverBoxes(lines: readonly PlanLine[], labels: PlanLabels, width: number, height: number): MaskBox[] {
  return lines.flatMap(({ text, boxes }) =>
    covered(text, labels).map(({ from, to, label }) => {
      const under = boxes.slice(from, to);
      const y0 = Math.min(...under.map((box) => box.y0));
      const y1 = Math.max(...under.map((box) => box.y1));
      const pad = (y1 - y0) * 0.12;
      const x = Math.max(0, Math.min(...under.map((box) => box.x0)) - pad);
      const y = Math.max(0, y0 - pad);
      return {
        x,
        y,
        w: Math.min(width, Math.max(...under.map((box) => box.x1)) + pad) - x,
        h: Math.min(height, y1 + pad) - y,
        label,
      };
    }),
  );
}

/** The names and contacts back in what the AI wrote. A number nobody has stays as it is written. */
export function uncover(text: string, labels: PlanLabels): string {
  return text.replace(/\[(이름|연락처)\s?(\d{1,3})\]|(이름|연락처)(\d{1,3})(?!\d)/g, (whole, kind?: string, number?: string, bareKind?: string, bareNumber?: string) => {
    const list = (kind ?? bareKind) === "이름" ? labels.names : labels.contacts;
    return list[Number(number ?? bareNumber) - 1] ?? whole;
  });
}

type Piece = { text: string; x0: number; x1: number; y0: number; y1: number };

/** Roughly how wide a letter is beside others of its font. */
function share(char: string): number {
  if (/[ㄱ-ㆎ가-힣一-鿿]/.test(char)) return 1;
  return /[\s.,:;'|!()[\]-]/.test(char) ? 0.35 : 0.58;
}

/**
 * The pieces of text a PDF page has, as lines. A PDF may hold a line letter by letter or a row of a
 * table as one piece a cell: what stands on one height is one line, with a space or {@link CELL} where
 * there is a gap.
 */
export function linesOf(pieces: readonly Piece[]): PlanLine[] {
  const rows: Piece[][] = [];
  for (const piece of [...pieces].filter((item) => item.text.trim() !== "").sort((a, b) => a.y1 - b.y1)) {
    const row = rows.at(-1);
    const near = row && Math.abs(row[0]!.y1 - piece.y1) < 0.5 * Math.min(row[0]!.y1 - row[0]!.y0, piece.y1 - piece.y0);
    if (near) row.push(piece);
    else rows.push([piece]);
  }
  return rows.map((row) => {
    let text = "";
    const boxes: CharBox[] = [];
    let end: number | null = null;
    for (const piece of row.sort((a, b) => a.x0 - b.x0)) {
      const size = piece.y1 - piece.y0;
      const gap = end === null ? 0 : piece.x0 - end;
      if (end !== null && gap > size * 0.15) {
        text += gap > size * 0.9 ? CELL : " ";
        boxes.push({ x0: end, y0: piece.y0, x1: piece.x0, y1: piece.y1 });
      }
      const chars = piece.text.split("");
      const whole = chars.reduce((sum, char) => sum + share(char), 0);
      let x = piece.x0;
      for (const char of chars) {
        const next = x + ((piece.x1 - piece.x0) * share(char)) / whole;
        boxes.push({ x0: x, y0: piece.y0, x1: next, y1: piece.y1 });
        x = next;
      }
      text += piece.text;
      end = piece.x1;
    }
    return { text, boxes };
  });
}

/** Pasted text, line by line. */
export function textLines(text: string): PlanLine[] {
  return text.split("\n").map((line) => ({ text: line, boxes: [] }));
}
