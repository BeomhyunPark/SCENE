/**
 * How 현장 운영 names a participant: 또래 then 이름 on one line, "94 박범현", the way the community calls
 * people (#287, user request 2026-11-17). Without a 또래 it is the name alone. Screen reader labels use
 * the same order. The participant screens use it too (내 조·숙소, #656); server shapes and the name sort stay as they are.
 */
export function participantLabel(person: { name: string; cohort: string | null }): string {
  const cohort = person.cohort?.trim();
  return cohort ? `${cohort} ${person.name}` : person.name;
}

/** The same, with a 나이 said as "6세 이하늘" in an event that asks ages (#1440), not a bare number before the name. */
export function participantLabelIn(person: { name: string; cohort: string | null }, cohortWord: string | undefined): string {
  const cohort = person.cohort?.trim();
  return cohort && cohortWord === "AGE" && /^\d+$/.test(cohort) ? `${cohort}세 ${person.name}` : participantLabel(person);
}
