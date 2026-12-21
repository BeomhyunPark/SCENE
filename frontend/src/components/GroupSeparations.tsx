import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMe } from "../api/session";
import { isApiError } from "../api/errors";
import type { BoardParticipant, GroupBoard } from "../api/groups";
import { SEPARATION_KEY, addSeparation, getSeparations, removeSeparation, type Separation } from "../api/groupSeparations";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { participantLabel } from "./participantLabel";
import { sentenceLines } from "./sentenceLines";
import "./GroupSeparations.css";
import { useSay } from "./eventWordsContext";
import { plain, type Say } from "../api/eventWords";

type Line = { tone: "success" | "error"; text: string };

/**
 * 같은 조 피하기 (DEC-125). Only an operator with GROUP_SEPARATION_MANAGE (the event OWNER, or someone the
 * OWNER granted it) gets the button; for everyone else this renders nothing and asks the server nothing, so no
 * pair, count or request shows on their board. The dialog lists each pair with where both are now, removes a
 * pair, and adds one from two people picked on the board. Manual moves on the board never look at pairs.
 */
export function GroupSeparations({ eventId, board }: { eventId: string; board: GroupBoard }) {
  const t = useSay();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  if (!permissions.data?.effective.includes(SEPARATION_KEY)) return null;
  return (
    <>
      <Button type="button" variant="tertiary" size={32} className="group-separations__open" onClick={() => setOpen(true)}>
        {t`같은 조 피하기`}
      </Button>
      {open ? <SeparationSheet eventId={eventId} board={board} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SeparationSheet({ eventId, board, onClose }: { eventId: string; board: GroupBoard; onClose: () => void }) {
  const t = useSay();
  const people = board.participants;
  const groupNames = new Map(board.groups.map((group) => [group.groupId, group.name]));
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: queryKeys.groupSeparations(eventId),
    queryFn: ({ signal }) => getSeparations(eventId, signal),
    staleTime: 0,
    retry: false,
  });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const needle = query.trim();
  const shown = needle ? people.filter((person) => participantLabel(person).includes(needle)) : people;
  const chosen = picked.filter((id) => byId.has(id));

  function label(id: string, name: string): string {
    const person = byId.get(id);
    return person ? participantLabel(person) : name;
  }

  function toggle(id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      // A third pick replaces the first, so two are always the latest picks.
      return [...current, id].slice(-2);
    });
  }

  async function run(action: () => Promise<string>, failure: (error: unknown) => string) {
    setBusy(true);
    setLine(null);
    let next: Line;
    try {
      next = { tone: "success", text: await action() };
    } catch (error) {
      next = { tone: "error", text: failure(error) };
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.groupSeparations(eventId) });
    setLine(next);
    setBusy(false);
  }

  function add() {
    if (chosen.length !== 2) return;
    const pair: [string, string] = [chosen[0]!, chosen[1]!];
    void run(
      async () => {
        await addSeparation(eventId, pair);
        setPicked([]);
        setQuery("");
        return "짝을 추가했어요.";
      },
      (error) =>
        isApiError(error, "CONFLICT")
          ? "이미 있는 짝이에요."
          : isApiError(error, "RESOURCE_NOT_FOUND")
            ? "신청을 취소한 사람이 있어요."
            : "추가하지 못했어요.",
    );
  }

  function remove(item: Separation) {
    void run(
      async () => {
        await removeSeparation(eventId, item.separationId);
        return "짝을 뺐어요.";
      },
      () => "빼지 못했어요.",
    );
  }

  return (
    <ConfirmDialog
      title={t`같은 조 피하기`}
      dismiss="닫기"
      onClose={onClose}
      scroll
      actions={
        <DialogAction variant="primary" loading={busy} disabled={chosen.length !== 2} onClick={add}>
          짝 더하기
        </DialogAction>
      }
    >
      <div className="separation-sheet">
        <p className="separation-sheet__note">{sentenceLines(t`자동 편성 때 두 사람을 서로 다른 조에 배정해요. 직접 옮길 때는 막지 않아요.`)}</p>

        <section aria-label="짝 목록">
          {list.isPending ? (
            <p className="separation-sheet__muted">불러오는 중이에요.</p>
          ) : list.isError ? (
            <p className="separation-sheet__muted">짝을 불러오지 못했어요.</p>
          ) : list.data.length === 0 ? (
            <p className="separation-sheet__muted">아직 짝이 없어요.</p>
          ) : (
            <ul className="separation-sheet__pairs">
              {list.data.map((item) => {
                const [first, second] = item.people;
                const names = `${label(first.participantId, first.name)} · ${label(second.participantId, second.name)}`;
                const where = placeOf(byId.get(first.participantId), byId.get(second.participantId), groupNames, t);
                return (
                  <li key={item.separationId} className={`separation-sheet__pair${where.together ? " separation-sheet__pair--together" : ""}`}>
                    <span className="separation-sheet__names">{names}</span>
                    <span className="separation-sheet__where">{where.text}</span>
                    <Button
                      type="button"
                      variant="tertiary"
                      size={32}
                      disabled={busy}
                      aria-label={`${names} 짝 빼기`}
                      onClick={() => remove(item)}
                    >
                      빼기
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <h3 className="separation-sheet__subtitle">짝 더하기 · 두 사람 고르기</h3>
        <label className="separation-sheet__search">
          <span className="separation-sheet__visually-hidden">이름 검색</span>
          <input
            className="separation-sheet__input"
            type="search"
            value={query}
            placeholder="이름 검색"
            autoComplete="off"
            onChange={(change) => setQuery(change.target.value)}
          />
        </label>
        <ul className="separation-sheet__people" aria-label="고를 사람">
          {shown.map((person) => (
            <li key={person.participantId}>
              <label className="separation-sheet__person">
                <input
                  type="checkbox"
                  checked={chosen.includes(person.participantId)}
                  aria-label={`${participantLabel(person)} 고르기`}
                  disabled={busy}
                  onChange={() => toggle(person.participantId)}
                />
                <span className="separation-sheet__name">{participantLabel(person)}</span>
              </label>
            </li>
          ))}
          {shown.length === 0 ? <li className="separation-sheet__muted separation-sheet__empty">찾는 사람이 없어요.</li> : null}
        </ul>
        <p
          className={`separation-sheet__line${line ? ` separation-sheet__line--${line.tone}` : ""}`}
          role={line?.tone === "error" ? "alert" : "status"}
        >
          {line ? sentenceLines(line.text) : ""}
        </p>
      </div>
    </ConfirmDialog>
  );
}

/**
 * Where the two are now, read from the board so a move shows at once: "같은 조 · 1조", with "(조장·부조장)" when
 * the two lead that group together, or each one's group.
 */
function placeOf(
  a: BoardParticipant | undefined,
  b: BoardParticipant | undefined,
  groupNames: Map<string, string>,
 t: Say = plain): { together: boolean; text: string } {
  const name = (person: BoardParticipant | undefined) => (person?.groupId ? groupNames.get(person.groupId) ?? "" : "미배정");
  if (a?.groupId && a.groupId === b?.groupId) {
    const leading = (a.leader || a.deputy) && (b.leader || b.deputy);
    return { together: true, text: t`같은 조 · ${name(a)}${leading ? t` (조장·부조장)` : ""}` };
  }
  return { together: false, text: `${name(a)} · ${name(b)}` };
}
