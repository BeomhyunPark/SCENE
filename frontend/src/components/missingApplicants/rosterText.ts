/**
 * 붙여 넣은 전체 명단 읽기 (DEC-182). Everything here runs in the browser: the pasted text is never sent.
 * It reads what churches keep: 엑셀 (사람마다 한 줄, or 셀마다 한 열), and 카톡·메모 ("소망셀" 아래 이름, "소망셀: 김하늘, 박민준").
 * Only the 셀, 이름 and 또래 come out; phone numbers and anything else in the paste are dropped here.
 */
export type RosterPerson = { unit: string; name: string; cohort: string | null };

/** Endings no Korean given name has, so the word is a 셀 name. 순·반·조·부 end real names (김영순), so they need a number or a colon. */
const UNIT_END = /(셀|목장|구역|팀|다락방|소그룹|공동체|모임|그룹|교구|마을|속회)$/;
const NUMBERED_UNIT = /^\d+\s*(순|반|조|부|속|셀|목장|구역|팀|다락방|교구|마을)$/;
const PHONE = /^\+?\d[\d-]{7,}$/;
const NAME_HEAD = /^(이름|성명|성함)$/;
const UNIT_HEAD = /^(소속|셀|셀이름|셀명|목장|순|반|조|구역|팀|부서|소그룹)$/;
const COHORT_HEAD = /^(또래|기수|나이|학번|생년|년생|출생연도|연도)$/;
const TITLE = /\s*(형제|자매|셀장|리더|부셀장|목자|순장|반장|조장|부조장|간사|집사|청년|님)$/;

const isUnit = (text: string, known: ReadonlySet<string>) =>
  known.has(squash(text)) || UNIT_END.test(text) || NUMBERED_UNIT.test(text);

const squash = (text: string) => text.replace(/\s+/g, "");

/** "88 김하늘", "김하늘(88)", "김하늘 자매", "1. 김하늘" → a name and a 또래; null when it is not a person. */
export function readPerson(raw: string): { name: string; cohort: string | null } | null {
  let text = raw.normalize("NFC").replace(/^\s*(?:\d+[.)]|(?:[-•·*✓✔☑□▪]\uFE0E?)+)\s*/, "").trim();
  let cohort: string | null = null;
  text = text.replace(/[([]\s*([^)\]]*)\s*[)\]]/g, (_, inside: string) => {
    cohort ??= readCohort(inside);
    return " ";
  });
  text = text
    .split(/\s+/)
    .filter((word) => {
      if (PHONE.test(word)) return false;
      const number = readCohort(word);
      if (number) cohort ??= number;
      return !number && !/^\d+$/.test(word);
    })
    .join(" ");
  // "88김하늘", "김하늘88"
  text = text.replace(/^(\d{2})(?=[가-힣])|(?<=[가-힣])(\d{2})$/g, (number) => {
    cohort ??= number;
    return "";
  });
  text = text.replace(TITLE, "").trim();
  const korean = squash(text);
  if (/^[가-힣]{2,5}$/.test(korean)) return { name: korean, cohort };
  if (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(text)) return { name: text, cohort };
  return null;
}

/** "88", "88또래", "1988년생" → "88". */
export function readCohort(raw: string): string | null {
  const match = /^['’]?(\d{4}|\d{2})\s*(?:또래|년생|생|기|학번)?$/.exec(raw.trim());
  return match ? match[1].slice(-2) : null;
}

export function readRoster(text: string, knownUnits: readonly string[] = []): RosterPerson[] {
  const known = new Set(knownUnits.map(squash).filter(Boolean));
  const lines = text.replace(/\r/g, "").split("\n");
  const people = lines.some((line) => line.trim().includes("\t")) ? fromCells(lines, known) : fromLines(lines, known);
  const seen = new Set<string>();
  return people.filter((person) => {
    const key = personKey(person);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const personKey = (person: RosterPerson) => `${person.unit}|${person.name}|${person.cohort ?? ""}`;

function fromLines(lines: readonly string[], known: ReadonlySet<string>): RosterPerson[] {
  const people: RosterPerson[] = [];
  let unit = "";
  const numbered = countsUp(lines.map((line) => line.trim().split(/\s+/)[0] ?? ""));
  for (const line of lines) {
    let rest = line.trim();
    if (!rest) continue;
    const headed = /^[[<【(]?\s*([^:：\]>】)]{1,20}?)\s*(?:\(\d+명?\))?\s*(?:[:：]|[\]>】)]\s*[:：]?)\s*(.*)$/.exec(rest);
    if (headed && !readCohort(headed[1])) {
      unit = headed[1].trim();
      rest = headed[2];
    } else {
      const bare = rest.replace(/\s*\(?\d+\s*명\)?$/, "").trim();
      if (isUnit(bare, known)) {
        unit = bare;
        continue;
      }
    }
    if (numbered) rest = rest.replace(/^\d+\s+/, "");
    for (const part of rest.split(/[,、/;，]+/)) for (const one of splitPeople(part)) add(people, unit, one);
  }
  return people;
}

/** "김하늘 박민준 91 이서연" on one line is three people; "88 김하늘 자매" is one. */
function splitPeople(part: string): string[] {
  const words = part.trim().split(/\s+/);
  const names = words.filter((word) => /^\d{0,2}[가-힣]{2,4}(\(.*\))?$/.test(word) && !TITLE.test(` ${word}`));
  if (names.length < 2) return [part];
  const out: string[] = [];
  let before = "";
  for (const word of words) {
    if (names.includes(word)) {
      out.push(`${before} ${word}`.trim());
      before = "";
    } else if (/^\d{2}$/.test(word)) before = word;
  }
  return out;
}

function fromCells(lines: readonly string[], known: ReadonlySet<string>): RosterPerson[] {
  const rows = lines.map((line) => line.split("\t").map((cell) => cell.trim())).filter((row) => row.some(Boolean));
  const people: RosterPerson[] = [];
  const headAt = rows.findIndex((row) => row.some((cell) => NAME_HEAD.test(squash(cell))));
  if (headAt >= 0) {
    // 사람마다 한 줄, 머리글 있음.
    const head = rows[headAt].map(squash);
    const nameAt = head.findIndex((cell) => NAME_HEAD.test(cell));
    const unitAt = head.findIndex((cell) => UNIT_HEAD.test(cell) || known.has(cell));
    const cohortAt = head.findIndex((cell) => COHORT_HEAD.test(cell));
    let unit = "";
    for (const row of rows.slice(headAt + 1)) {
      // 병합한 셀 칸은 첫 줄에만 값이 있다.
      if (unitAt >= 0 && row[unitAt]) unit = row[unitAt];
      const cohort = cohortAt >= 0 ? readCohort(row[cohortAt] ?? "") : null;
      add(people, unit, `${cohort ?? ""} ${row[nameAt] ?? ""}`);
    }
    return people;
  }
  const units = rows[0].filter((cell) => cell && isUnit(cell, known));
  if (units.length >= 2 && units.length === rows[0].filter(Boolean).length) {
    // 셀마다 한 열.
    rows[0].forEach((unit, at) => {
      if (unit) for (const row of rows.slice(1)) add(people, unit, row[at] ?? "");
    });
    return people;
  }
  // 머리글 없는 표: 칸마다 셀 이름인지 사람인지 읽는다.
  const numbered = countsUp(rows.map((row) => row[0]));
  let unit = "";
  for (const row of rows) {
    const cells = numbered ? row.slice(1) : row;
    let cohort: string | null = null;
    const names: string[] = [];
    for (const cell of cells) {
      if (!cell) continue;
      if (isUnit(cell, known)) unit = cell;
      else if (readCohort(cell)) cohort = readCohort(cell);
      else names.push(cell);
    }
    for (const name of names) add(people, unit, names.length === 1 && cohort ? `${cohort} ${name}` : name);
  }
  return people;
}

/** 1, 2, 3 … down the first column is a line number, not a 또래. */
function countsUp(firsts: readonly string[]): boolean {
  const numbers = firsts.filter((text) => /^\d{1,3}$/.test(text)).map(Number);
  return numbers.length >= 3 && numbers.every((number, index) => index === 0 || number === numbers[index - 1] + 1 || number === 1);
}

function add(people: RosterPerson[], unit: string, raw: string) {
  const person = readPerson(raw);
  if (person) people.push({ unit, ...person });
}

/** The roster as text again, for 명단 고치기. */
export function rosterText(people: readonly RosterPerson[]): string {
  const units = [...new Set(people.map((person) => person.unit))];
  return units
    .map((unit) => {
      const names = people.filter((person) => person.unit === unit).map((person) => (person.cohort ? `${person.cohort} ${person.name}` : person.name));
      return [...(unit ? [UNIT_END.test(unit) || NUMBERED_UNIT.test(unit) ? unit : `${unit}:`] : []), ...names].join("\n");
    })
    .join("\n\n");
}
