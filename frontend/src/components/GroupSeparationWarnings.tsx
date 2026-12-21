import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GroupBoard } from "../api/groups";
import { SEPARATION_KEY, getSeparations } from "../api/groupSeparations";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { participantLabel } from "./participantLabel";
import "./GroupSeparations.css";
import { useSay } from "./eventWordsContext";

/**
 * 같은 조 피하기 warnings on the board (DEC-125 결정 대기 3): only for an operator with GROUP_SEPARATION_MANAGE.
 * Pairs come from the holder-only list; whether a pair shares a group is read from the board itself, so a move
 * shows at once. For everyone else the provider asks nothing and every chip and mark renders nothing.
 */
type Warnings = { byGroup: Map<string, number>; byPerson: Map<string, string[]> };

const EMPTY: Warnings = { byGroup: new Map(), byPerson: new Map() };
const WarningsContext = createContext<Warnings>(EMPTY);

export function SeparationWarningsProvider({ eventId, board, children }: { eventId: string; board: GroupBoard | undefined; children: ReactNode }) {
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const holder = permissions.data?.effective.includes(SEPARATION_KEY) ?? false;
  const pairs = useQuery({
    queryKey: queryKeys.groupSeparations(eventId),
    queryFn: ({ signal }) => getSeparations(eventId, signal),
    enabled: holder,
    retry: false,
  });
  const value = useMemo<Warnings>(() => {
    if (!holder || !board || !pairs.data) return EMPTY;
    const people = new Map(board.participants.map((person) => [person.participantId, person]));
    const byGroup = new Map<string, number>();
    const byPerson = new Map<string, string[]>();
    for (const pair of pairs.data) {
      const [a, b] = pair.people.map((item) => people.get(item.participantId));
      if (!a || !b || a.groupId === null || a.groupId !== b.groupId) continue;
      byGroup.set(a.groupId, (byGroup.get(a.groupId) ?? 0) + 1);
      byPerson.set(a.participantId, [...(byPerson.get(a.participantId) ?? []), participantLabel(b)]);
      byPerson.set(b.participantId, [...(byPerson.get(b.participantId) ?? []), participantLabel(a)]);
    }
    return { byGroup, byPerson };
  }, [holder, board, pairs.data]);
  return <WarningsContext.Provider value={value}>{children}</WarningsContext.Provider>;
}

/** On a group's head: how many pairs share this group. */
export function SeparationGroupChip({ groupId }: { groupId: string }) {
  const t = useSay();
  const count = useContext(WarningsContext).byGroup.get(groupId) ?? 0;
  if (count === 0) return null;
  return <span className="separation-chip">{t`같은 조 피하기`} {count}쌍</span>;
}

/** Next to a member: a warning that names the other one of the pair when pressed. */
export function SeparationMark({ participantId }: { participantId: string }) {
  const t = useSay();
  const others = useContext(WarningsContext).byPerson.get(participantId);
  const [open, setOpen] = useState(false);
  if (!others) return null;
  const text = t`같은 조 피하기: ${others.join(", ")}`;
  return (
    <span className="separation-mark-wrap">
      <button
        type="button"
        className="separation-mark"
        aria-label={text}
        aria-expanded={open}
        title={text}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        !
      </button>
      {open ? (
        <span className="separation-mark__text" role="status">
          {text}
        </span>
      ) : null}
    </span>
  );
}
