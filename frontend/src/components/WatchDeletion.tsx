import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import {
  deleteWatchAccount,
  deleteWatchParticipant,
  deleteWatchSpace,
  findDeletion,
  type DeletionAccount,
  type DeletionParticipant,
} from "../api/watch";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { eventDateRange, formatPublishedAt } from "./eventFormat";
import { withJosa } from "./josa";
import { blockLabel } from "./watchDeletionLabels";

type Found = { accounts: DeletionAccount[]; participants: DeletionParticipant[] };
type Asking = { kind: "account"; account: DeletionAccount } | { kind: "participant"; participant: DeletionParticipant };

/**
 * 삭제 요청 (#1394): an email finds the account, a phone number finds who applied with it. Names come
 * masked from the server. Every delete asks once more and cannot be undone.
 */
export function WatchDeletion({ watchKey }: { watchKey: string }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; result: Found } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [done, setDone] = useState(false);

  const finding = useMutation({
    mutationFn: (q: string) => findDeletion(watchKey, q).then((result) => ({ query: q, result })),
    onSuccess: (next) => setFound(next),
  });
  const deleting = useMutation({
    mutationFn: (what: Asking) =>
      (what.kind === "account"
        ? deleteWatchAccount(watchKey, what.account.userId)
        : deleteWatchParticipant(watchKey, what.participant.participantId)
      ).then(() => undefined),
    onSuccess: () => {
      setAsking(null);
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.watch(watchKey) });
      if (found) finding.mutate(found.query);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    setDone(false);
    finding.mutate(q);
  }

  const result = found?.result;
  const empty = result && result.accounts.length === 0 && result.participants.length === 0;
  return (
    <section className="watch__section watch__section--delete" aria-labelledby="watch-delete">
      <h2 id="watch-delete" className="watch__section-title">
        삭제 요청
      </h2>
      <form className="watch__find" onSubmit={submit}>
        <input
          className="watch__search-input watch__find-input"
          type="text"
          aria-label="이메일 또는 전화번호"
          placeholder="이메일 또는 전화번호"
          autoComplete="off"
          value={query}
          onChange={(change) => setQuery(change.target.value)}
        />
        <Button type="submit" variant="secondary" size={40} loading={finding.isPending}>
          찾기
        </Button>
      </form>
      {finding.isError ? <p className="watch__facts">찾지 못했어요.</p> : null}
      {done ? (
        <p className="watch__facts" role="status">
          지웠어요.
        </p>
      ) : null}
      {empty ? (
        <p className="watch__facts" role="status">
          찾는 사람이 없어요.
        </p>
      ) : null}
      {result && result.accounts.length > 0 ? (
        <ul className="watch__panel">
          {result.accounts.map((account) => (
            <li key={account.userId} className="watch__found">
              <span className="watch__now-main">
                <span className="watch__now-name">{account.name}</span>
                <span className="watch__facts">{formatPublishedAt(account.signedUpAt)} 가입</span>
                {account.spaces.map((space) => (
                  <span key={space.spaceId} className="watch__facts">
                    {space.name}
                    {space.deleted ? <span className="watch__tag watch__tag--error watch__tag--inline">같이 지워짐</span> : null}
                  </span>
                ))}
                {account.blocks.map((block, index) => (
                  <span key={index} className="watch__block">
                    {blockLabel(block)}
                  </span>
                ))}
              </span>
              <Button
                variant="danger-outline"
                size={32}
                disabled={account.blocks.length > 0}
                onClick={() => setAsking({ kind: "account", account })}
              >
                계정 지우기
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {result && result.participants.length > 0 ? (
        <ul className="watch__panel">
          {result.participants.map((person) => (
            <li key={person.participantId} className="watch__found">
              <span className="watch__now-main">
                <span className="watch__now-name">{person.name}</span>
                <span className="watch__facts">
                  {[person.spaceName, person.eventName, eventDateRange(person)].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Button variant="danger-outline" size={32} onClick={() => setAsking({ kind: "participant", participant: person })}>
                지우기
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title={
            asking.kind === "account"
              ? `${withJosa(asking.account.name, "을/를")} 지울까요?`
              : `${asking.participant.eventName}의 ${withJosa(asking.participant.name, "을/를")} 지울까요?`
          }
          dismiss="취소"
          onClose={() => setAsking(null)}
          actions={
            <DialogAction variant="danger" loading={deleting.isPending} onClick={() => deleting.mutate(asking)}>
              지우기
            </DialogAction>
          }
        >
          <p>
            {asking.kind === "account" && asking.account.spaces.some((space) => space.deleted)
              ? `${asking.account.spaces
                  .filter((space) => space.deleted)
                  .map((space) => space.name)
                  .join(", ")}도 같이 지워져요. 되돌릴 수 없어요.`
              : "되돌릴 수 없어요."}
          </p>
          {deleting.isError ? <p className="watch__block">{isApiError(deleting.error, "CONFLICT") ? "지금은 지울 수 없어요. 다시 찾아 주세요." : "지우지 못했어요."}</p> : null}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

/** 조직 지우기 on an opened organization card: the name typed back, like 개인정보 삭제. */
export function WatchSpaceDelete({ watchKey, spaceId, name }: { watchKey: string; spaceId: string; name: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const deleting = useMutation({
    mutationFn: () => deleteWatchSpace(watchKey, spaceId, typed.trim()),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.watch(watchKey) });
    },
  });
  return (
    <>
      <Button variant="danger-text" size={32} className="watch__space-delete" onClick={() => setOpen(true)}>
        조직 지우기
      </Button>
      {open ? (
        <ConfirmDialog
          title={`${withJosa(name, "을/를")} 지울까요?`}
          dismiss="취소"
          onClose={() => setOpen(false)}
          actions={
            <DialogAction variant="danger" loading={deleting.isPending} disabled={typed.trim() !== name} onClick={() => deleting.mutate()}>
              지우기
            </DialogAction>
          }
        >
          <p>행사와 참가자까지 모두 지워져요. 되돌릴 수 없어요.</p>
          <input
            className="watch__search-input watch__find-input"
            aria-label="조직 이름"
            placeholder={name}
            autoComplete="off"
            data-autofocus
            value={typed}
            onChange={(change) => setTyped(change.target.value)}
          />
          {deleting.isError ? (
            <p className="watch__block">{isApiError(deleting.error) && deleting.error.status === 409 ? "진행 중인 행사가 있어요." : "지우지 못했어요."}</p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
