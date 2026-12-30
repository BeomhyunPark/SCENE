import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import type { Headcount as HeadcountData, HeadcountMember, HeadcountSource } from "../api/headcounts";
import { reloadQuery } from "../api/queryClient";
import { NoticeToast } from "./BoardParts";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { useSay } from "./eventWordsContext";
import { PhoneIcon } from "./Icon";
import { participantLabel } from "./participantLabel";
import { RetryButton } from "./RetryButton";
import { SegmentedControl } from "./SegmentedControl";
import { sentenceLines } from "./sentenceLines";
import { useBoardNotice } from "./useBoardNotice";
import "./EventGroups.css";
import "./Headcount.css";

/** Two people count one bus from both ends, so an open list reads the others' marks this often. */
export const HEADCOUNT_REFRESH_MS = 5_000;

/**
 * 인원 확인 (DEC-176): one list for the 담당 of a vehicle, a 조장 and an operator. A tap shows at once and is saved behind
 * it, also while earlier taps are still on their way; a tap that could not be saved goes back and says so. 전화 is only on
 * people who are not here: the number is read when pressed (the server logs it) and dialled.
 */
export function Headcount({
  source,
  queryKey,
  titled,
  missing,
  head,
  onError,
  onClosed,
}: {
  source: HeadcountSource;
  queryKey: QueryKey;
  /** The 조 names above the people: in a vehicle, not in one's own group. */
  titled: boolean;
  /** What to say when this list is not the reader's to count (any more). */
  missing: string;
  /** Draws the top line with the title and 다시 세기. */
  head: (name: string | null, restart: ReactNode) => ReactNode;
  onError?: (error: unknown) => void;
  /** After the list closed and its last taps were saved, so the numbers read elsewhere have them. */
  onClosed: () => void;
}) {
  const t = useSay();
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => source.read(signal),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: HEADCOUNT_REFRESH_MS,
    refetchIntervalInBackground: false,
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  /** Taps the last read does not have yet. */
  const [taps, setTaps] = useState<ReadonlyMap<string, boolean>>(new Map());
  const saving = useRef(new Map<string, Promise<void>>());
  const closed = useRef(false);
  const [notice, setNotice] = useBoardNotice();
  const [asking, setAsking] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [phones, setPhones] = useState<ReadonlyMap<string, string>>(new Map());
  /** Null shows everyone. Otherwise the people not here when it was chosen stay, so a tap never moves the next row. */
  const [only, setOnly] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (query.error) onError?.(query.error);
  }, [query.error, onError]);

  useEffect(() => {
    const left = saving.current;
    closed.current = false;
    return () => {
      closed.current = true;
      if (left.size === 0) onClosed();
      else void Promise.all(left.values()).then(onClosed);
    };
  }, [onClosed]);

  const data = query.data && withTaps(query.data, taps);
  const lost = isApiError(query.error, "RESOURCE_NOT_FOUND");

  function forget(ids: Iterable<string>) {
    setTaps((current) => {
      const next = new Map(current);
      for (const id of ids) next.delete(id);
      return next;
    });
  }

  /** Saves one person's taps in order, different people's side by side; the last one to finish reads the list again. */
  function mark(member: HeadcountMember, present: boolean) {
    const id = member.participantId;
    setNotice(null);
    setTaps((current) => new Map(current).set(id, present));
    const saved: Promise<void> = (saving.current.get(id) ?? Promise.resolve())
      .then(() => source.mark(id, present))
      .then(
        () => true,
        (error: unknown) => {
          if (closed.current) return false;
          if (saving.current.get(id) === saved) forget([id]);
          setNotice({ tone: "error", text: failure(error) });
          return false;
        },
      )
      .then(async () => {
        if (saving.current.get(id) === saved) saving.current.delete(id);
        if (saving.current.size > 0 || closed.current) return;
        const read = (await reloadQuery(query)) as { isSuccess: boolean };
        if (read.isSuccess && saving.current.size === 0 && !closed.current) setTaps(new Map());
      });
    saving.current.set(id, saved);
  }

  async function restart() {
    setRestarting(true);
    try {
      await Promise.all(saving.current.values());
      await source.restart();
      setTaps(new Map());
      setOnly(null);
      setNotice(null);
      await reloadQuery(query);
    } catch (error) {
      setNotice({ tone: "error", text: failure(error) });
    }
    setRestarting(false);
    setAsking(false);
  }

  async function call(member: HeadcountMember) {
    setNotice(null);
    try {
      const phone = await source.phone(member.participantId);
      if (!phone) {
        setNotice({ tone: "info", text: "연락처가 없어요." });
        return;
      }
      setPhones((current) => new Map(current).set(member.participantId, phone));
      const link = document.createElement("a");
      link.href = telHref(phone);
      link.click();
    } catch (error) {
      setNotice({ tone: "error", text: isApiError(error, "FORBIDDEN") ? "연락처를 볼 권한이 없어요." : "연락처를 불러오지 못했어요." });
    }
  }

  const people = data?.sections.flatMap((section) => section.members) ?? [];
  const here = people.filter((member) => member.present).length;
  const shown = (member: HeadcountMember) => only === null || !member.present || only.has(member.participantId);
  const rows = people.filter(shown).length;

  return (
    <div className="headcount">
      <div className="headcount__top">
        {head(
          data?.name ?? null,
          <button type="button" className="headcount__restart" disabled={lost || here === 0} onClick={() => setAsking(true)}>
            다시 세기
          </button>,
        )}
        {data && !lost ? (
          <div className="headcount__sum">
            <p className={`headcount__count${here === people.length ? " headcount__count--all" : ""}`} role="status" aria-label={`${people.length}명 중 ${here}명`}>
              <strong>{here}</strong>/{people.length}명
            </p>
            <SegmentedControl
              className="headcount__filter"
              label="보기"
              options={[
                { value: "all", label: "전체" },
                { value: "missing", label: `안 온 사람 ${people.length - here}` },
              ]}
              value={only === null ? "all" : "missing"}
              onChange={(value) => setOnly(value === "all" ? null : new Set(people.filter((member) => !member.present).map((member) => member.participantId)))}
            />
          </div>
        ) : null}
      </div>
      {lost ? (
        <p className="headcount__note">{sentenceLines(missing)}</p>
      ) : !data ? (
        query.isError ? (
          <div className="headcount__note">
            <p>명단을 불러오지 못했어요.</p>
            <RetryButton loading={query.isFetching} onClick={() => reloadQuery(query)}>
              다시 시도
            </RetryButton>
          </div>
        ) : (
          <p className="headcount__note">불러오는 중이에요.</p>
        )
      ) : (
        <>
          {query.isError ? (
            <p className="headcount__stale" role="status">
              연결이 끊겨 지난 명단을 보여 드려요.
            </p>
          ) : null}
          {rows === 0 ? <p className="headcount__note">모두 왔어요.</p> : null}
          {data.sections.map((section, index) => {
            const visible = section.members.filter(shown);
            if (visible.length === 0) return null;
            const name = titled && (section.name !== null || data.sections.length > 1) ? (section.name ?? t`조 없음`) : null;
            return (
              <section key={section.name ?? `none-${index}`} className="headcount__group" aria-label={name ?? data.name}>
                {name ? (
                  <h3 className="headcount__group-title">
                    {name}{" "}
                    <span>
                      {section.members.filter((member) => member.present).length}/{section.members.length}
                    </span>
                  </h3>
                ) : null}
                <ul className="headcount__list">
                  {visible.map((member) => (
                    <Row
                      key={member.participantId}
                      member={member}
                      phone={phones.get(member.participantId) ?? null}
                      onMark={(present) => mark(member, present)}
                      onCall={() => call(member)}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
      <NoticeToast notice={notice} raised={false} onClose={() => setNotice(null)} />
      {asking ? (
        <ConfirmDialog
          title="처음부터 다시 셀까요?"
          dismiss="취소"
          dismissDisabled={restarting}
          touch
          onClose={() => setAsking(false)}
          actions={
            <DialogAction loading={restarting} onClick={() => void restart()}>
              다시 세기
            </DialogAction>
          }
        >
          <p>확인한 {here}명의 표시를 모두 지워요.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function Row({
  member,
  phone,
  onMark,
  onCall,
}: {
  member: HeadcountMember;
  phone: string | null;
  onMark: (present: boolean) => void;
  onCall: () => Promise<void>;
}) {
  const [calling, setCalling] = useState(false);
  const label = participantLabel(member);
  return (
    <li className={`headcount__row${member.present ? " headcount__row--here" : ""}`}>
      <label>
        <input type="checkbox" checked={member.present} onChange={(change) => onMark(change.target.checked)} />
        <span className="headcount__name">{label}</span>
        {member.notArrived && !member.present ? <span className="headcount__tag">미도착</span> : null}
      </label>
      {member.present ? null : phone ? (
        <a className="headcount__call" href={telHref(phone)} aria-label={`${label} 전화 ${phone}`}>
          <PhoneIcon />
          {phone}
        </a>
      ) : (
        <button
          type="button"
          className="headcount__call"
          aria-label={`${label} 전화`}
          disabled={calling}
          onClick={() => {
            setCalling(true);
            void onCall().finally(() => setCalling(false));
          }}
        >
          <PhoneIcon />
          전화
        </button>
      )}
    </li>
  );
}

function withTaps(data: HeadcountData, taps: ReadonlyMap<string, boolean>): HeadcountData {
  if (taps.size === 0) return data;
  return {
    ...data,
    sections: data.sections.map((section) => ({
      ...section,
      members: section.members.map((member) => ({ ...member, present: taps.get(member.participantId) ?? member.present })),
    })),
  };
}

function failure(error: unknown): string {
  if (isApiError(error, "EVENT_ENDED")) return "종료한 행사라 저장하지 않았어요.";
  if (isApiError(error, "EVENT_ARCHIVED")) return "보관한 행사라 저장하지 않았어요.";
  if (isApiError(error, "FORBIDDEN")) return "차량 권한이 없어 저장하지 않았어요.";
  if (isApiError(error, "RESOURCE_NOT_FOUND")) return "그사이 명단이 바뀌었어요.";
  return "저장하지 못했어요. 다시 눌러 주세요.";
}

function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
