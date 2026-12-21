import { useState } from "react";
import { useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import type { BoardParticipant, GroupBoard } from "../api/groups";
import { Button } from "./Button";
import { participantLabel } from "./participantLabel";
import { sentenceLines } from "./sentenceLines";
import "./GroupSeparations.css";
import { plain, type Say } from "../api/eventWords";
import { useSay } from "./eventWordsContext";

export type StoredPair = {
  id: string;
  people: [{ participantId: string; name: string }, { participantId: string; name: string }];
};

type Line = { tone: "success" | "error"; text: string };

/**
 * A pair list with 빼기 and a two-person picker with 짝 더하기, shown inside the 자동 편성 window for 꼭 같은 조
 * (DEC-126 §11) and, for a holder of the key only, 같은 조 피하기 (DEC-125). It reuses the 같은 조 피하기 sheet's
 * list styles; the caller owns the query and the requests.
 */
export function PairManager({
  name,
  board,
  list,
  queryKey,
  onAdd,
  onRemove,
}: {
  /** The section's name, for the regions' accessible names. */
  name: string;
  board: GroupBoard;
  list: UseQueryResult<StoredPair[]>;
  queryKey: readonly unknown[];
  onAdd: (pair: [string, string]) => Promise<unknown>;
  onRemove: (id: string) => Promise<unknown>;
}) {
  const t = useSay();
  const people = board.participants;
  const groupNames = new Map(board.groups.map((group) => [group.groupId, group.name]));
  const byId = new Map(people.map((person) => [person.participantId, person]));
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const needle = query.trim();
  const shown = needle ? people.filter((person) => participantLabel(person).includes(needle)) : people;
  const chosen = picked.filter((id) => byId.has(id));

  const label = (id: string, fallback: string) => {
    const person = byId.get(id);
    return person ? participantLabel(person) : fallback;
  };

  async function run(action: () => Promise<string>, failure: (error: unknown) => string) {
    setBusy(true);
    setLine(null);
    let next: Line;
    try {
      next = { tone: "success", text: await action() };
    } catch (error) {
      next = { tone: "error", text: failure(error) };
    }
    await queryClient.invalidateQueries({ queryKey });
    setLine(next);
    setBusy(false);
  }

  function add() {
    if (chosen.length !== 2) return;
    const pair: [string, string] = [chosen[0]!, chosen[1]!];
    void run(
      async () => {
        await onAdd(pair);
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

  return (
    <div className="separation-sheet">
      <section aria-label={`${name} 목록`}>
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
              return (
                <li key={item.id} className="separation-sheet__pair">
                  <span className="separation-sheet__names">{names}</span>
                  <span className="separation-sheet__where">
                    {where(byId.get(first.participantId), byId.get(second.participantId), groupNames, t)}
                  </span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size={32}
                    disabled={busy}
                    aria-label={`${names} 짝 빼기`}
                    onClick={() =>
                      void run(
                        async () => {
                          await onRemove(item.id);
                          return "짝을 뺐어요.";
                        },
                        () => "빼지 못했어요.",
                      )
                    }
                  >
                    빼기
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <label className="separation-sheet__search">
        <span className="separation-sheet__visually-hidden">{name} 이름 검색</span>
        <input
          className="separation-sheet__input"
          type="search"
          value={query}
          placeholder="이름 검색"
          autoComplete="off"
          onChange={(change) => setQuery(change.target.value)}
        />
      </label>
      <ul className="separation-sheet__people" aria-label={`${name} 고를 사람`}>
        {shown.map((person) => (
          <li key={person.participantId}>
            <label className="separation-sheet__person">
              <input
                type="checkbox"
                checked={chosen.includes(person.participantId)}
                aria-label={`${participantLabel(person)} 고르기`}
                disabled={busy}
                onChange={() =>
                  setPicked((current) =>
                    current.includes(person.participantId)
                      ? current.filter((id) => id !== person.participantId)
                      : [...current, person.participantId].slice(-2),
                  )
                }
              />
              <span className="separation-sheet__name">{participantLabel(person)}</span>
            </label>
          </li>
        ))}
        {shown.length === 0 ? <li className="separation-sheet__muted separation-sheet__empty">찾는 사람이 없어요.</li> : null}
      </ul>
      <div>
        <Button type="button" variant="secondary" size={32} loading={busy} disabled={chosen.length !== 2} onClick={add}>
          짝 더하기
        </Button>
      </div>
      <p
        className={`separation-sheet__line${line ? ` separation-sheet__line--${line.tone}` : ""}`}
        role={line?.tone === "error" ? "alert" : "status"}
      >
        {line ? sentenceLines(line.text) : ""}
      </p>
    </div>
  );
}

function where(a: BoardParticipant | undefined, b: BoardParticipant | undefined, names: Map<string, string>, t: Say = plain): string {
  const place = (person: BoardParticipant | undefined) => (person?.groupId ? (names.get(person.groupId) ?? t`조`) : "미배정");
  if (a?.groupId && a.groupId === b?.groupId) return t`같은 조 · ${place(a)}`;
  return `${place(a)} · ${place(b)}`;
}
