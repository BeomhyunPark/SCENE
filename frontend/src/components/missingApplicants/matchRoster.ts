import type { ApplicationTable } from "../../api/applications";
import { personKey, type RosterPerson } from "./rosterText";

/** Someone who applied, as much of them as telling two people apart needs. */
export type Applied = { applicationId: string; name: string; cohort: string | null; unit: string | null };

export type Standing =
  | { kind: "applied" }
  /** 취소한 사람: not asked again, so never in the count or in the text for the 셀장. */
  | { kind: "withdrawn" }
  | { kind: "missing" }
  /** Same name with another 또래, or one letter apart: the operator says whether it is the same person. */
  | { kind: "ask"; applied: Applied };

export type Matched = { person: RosterPerson; standing: Standing };

/** `personKey` → the application it is, or that application with "!" before it for "다른 사람". */
export type Answers = Record<string, string>;

const text = (value: Record<string, unknown> | undefined) => (typeof value?.text === "string" ? value.text.trim() : "");
const squash = (value: string) => value.normalize("NFC").replace(/\s+/g, "").toLowerCase();
const year = (value: string | null) => (value ? value.replace(/\D/g, "").slice(-2) : "");

/** Everyone who applied, waiting for a seat included. */
export function appliedOf(table: ApplicationTable): Applied[] {
  const id = (find: (column: ApplicationTable["columns"][number]) => boolean) => table.columns.find(find)?.fieldId ?? "";
  const name = id((column) => column.systemKey === "NAME");
  const cohort = id((column) => column.systemKey === "COHORT");
  const cell = id((column) => column.presetKey === "CELL");
  const middle = id((column) => column.presetKey === "MIDDLE_GROUP");
  return [
    ...table.rows.map((row) => ({
      applicationId: row.applicationId,
      name: text(row.answers[name]),
      cohort: text(row.answers[cohort]) || null,
      unit: text(row.answers[cell]) || text(row.answers[middle]) || null,
    })),
    ...table.waiting.map((one) => ({ applicationId: one.applicationId, name: one.name, cohort: null, unit: null })),
  ].filter((one) => one.name);
}

/** "박 민준", "김하늘(88)" or "88 김하늘" in the name answer still reads as the name. */
const nameKey = (name: string) => squash(name.replace(/\(.*?\)/g, "").replace(/\d+/g, ""));

export function matchRoster(people: readonly RosterPerson[], table: ApplicationTable, answers: Answers = {}): Matched[] {
  const free = new Set(appliedOf(table));
  const standing = new Map<RosterPerson, Standing>();
  const take = (person: RosterPerson, one: Applied) => {
    free.delete(one);
    standing.set(person, { kind: "applied" });
  };
  const left = () => people.filter((person) => !standing.has(person));
  const sameName = (person: RosterPerson) => [...free].filter((one) => nameKey(one.name) === squash(person.name));
  const agrees = (person: RosterPerson, one: Applied) => Boolean(person.cohort && one.cohort) && year(person.cohort) === year(one.cohort);
  const clashes = (person: RosterPerson, one: Applied) => Boolean(person.cohort && one.cohort) && year(person.cohort) !== year(one.cohort);
  const sameUnit = (person: RosterPerson, one: Applied) => Boolean(person.unit && one.unit) && squash(person.unit) === squash(one.unit!);
  const refused = (person: RosterPerson, one: Applied) => answers[personKey(person)] === `!${one.applicationId}`;

  // 운영자가 이미 답한 사람, 또래까지 같은 사람, 셀까지 같은 사람 순서로 먼저 짝을 짓는다.
  for (const person of people) {
    const one = [...free].find((item) => item.applicationId === answers[personKey(person)]);
    if (one) take(person, one);
  }
  for (const same of [agrees, (person: RosterPerson, one: Applied) => sameUnit(person, one) && !clashes(person, one)]) {
    for (const person of left()) {
      const one = sameName(person).find((item) => same(person, item));
      if (one) take(person, one);
    }
  }
  // 남은 동명이인: 신청자가 명단 사람보다 적으면 누구인지 알 수 없으니 묻는다.
  for (const person of left()) {
    const same = sameName(person).filter((one) => !refused(person, one));
    if (same.length === 0) continue;
    const rivals = left().filter((other) => other.name === person.name);
    const clear = same.find((one) => !clashes(person, one));
    if (clear && rivals.length <= same.length) take(person, clear);
    else standing.set(person, { kind: "ask", applied: clear ?? same[0] });
  }
  const withdrawn = new Set(table.withdrawn.map((one) => nameKey(one.name)));
  for (const person of left()) {
    // 한 글자만 다른 이름은 같은 셀이나 같은 또래일 때만 묻는다.
    const near = [...free].find((one) => !refused(person, one) && oneLetterApart(nameKey(one.name), squash(person.name)) && (agrees(person, one) || (sameUnit(person, one) && !clashes(person, one))));
    if (withdrawn.has(squash(person.name))) standing.set(person, { kind: "withdrawn" });
    else standing.set(person, near ? { kind: "ask", applied: near } : { kind: "missing" });
  }
  return people.map((person) => ({ person, standing: standing.get(person)! }));
}

function oneLetterApart(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 3) return false;
  return [...a].filter((letter, index) => letter !== b[index]).length === 1;
}
