import type { BoardParticipant } from "../api/groups";

/** 조장, 부조장, 나머지 순. 같은 무리 안에서는 저장된 순서를 지킨다. */
export function leadersFirst(members: BoardParticipant[]): BoardParticipant[] {
  const rank = (person: BoardParticipant) => (person.leader ? 0 : person.deputy ? 1 : 2);
  return members.map((person, index) => ({ person, index })).sort((a, b) => rank(a.person) - rank(b.person) || a.index - b.index).map((item) => item.person);
}
