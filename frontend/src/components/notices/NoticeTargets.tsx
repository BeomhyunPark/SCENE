import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { EventDetail } from "../../api/events";
import {
  getNoticeAudienceOptions,
  hasPicks,
  noticeGroups,
  type NoticeAudienceType,
  type NoticeOption,
  type NoticePickKind,
  type NoticePicks,
} from "../../api/notices";
import { queryKeys } from "../../api/queryKeys";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { useSay } from "../eventWordsContext";
import { ChevronDownIcon } from "../Icon";

function useAudienceOptions(event: EventDetail) {
  return useQuery({
    queryKey: queryKeys.noticeAudience(event.eventId),
    queryFn: ({ signal }) => getNoticeAudienceOptions(event.eventId, signal),
  });
}

/** "3호차", and "올 때 3호차" so both ways of a trip read apart. */
function pickName(option: NoticeOption): string {
  return option.leg === "RETURN" ? `올 때 ${option.name}` : option.name;
}

type Kind = { kind: NoticePickKind; label: string; options: NoticeOption[] };

/** 조·차량·방 (DEC-178): one chip per kind that has a publication; it opens the list to tick from. */
export function NoticeTargets({ event, value, onChange }: { event: EventDetail; value: NoticePicks; onChange: (next: NoticePicks) => void }) {
  const t = useSay();
  const options = useAudienceOptions(event).data;
  const [open, setOpen] = useState<Kind | null>(null);
  const kinds: Kind[] = [
    { kind: "GROUP" as const, label: "조", options: options?.groups ?? [] },
    { kind: "RIDE" as const, label: "차량", options: options?.rides ?? [] },
    { kind: "ROOM" as const, label: "숙소", options: options?.rooms ?? [] },
  ].filter((one) => one.options.length > 0);
  if (kinds.length === 0) return null;
  return (
    <div className="notice-targets">
      {kinds.map((one) => {
        const picked = value.items.filter((item) => item.kind === one.kind);
        return (
          <button
            key={one.kind}
            type="button"
            className="notices__filter scene-press scene-press--chip"
            aria-pressed={picked.length > 0}
            aria-haspopup="dialog"
            onClick={() => setOpen(one)}
          >
            {picked.length > 0 ? picked.map((item) => item.name).join(", ") : t(one.label)}
            <ChevronDownIcon />
          </button>
        );
      })}
      {open ? (
        <TargetDialog
          kind={open}
          title={t(open.label)}
          chosen={value.items.filter((item) => item.kind === open.kind).map((item) => item.id)}
          onClose={() => setOpen(null)}
          onDone={(ids) => {
            const picked = open.options.filter((one) => ids.includes(one.id)).map((one) => ({ kind: open.kind, id: one.id, name: pickName(one) }));
            onChange({ ...value, items: [...value.items.filter((item) => item.kind !== open.kind), ...picked] });
            setOpen(null);
          }}
        />
      ) : null}
    </div>
  );
}

function TargetDialog({
  kind,
  title,
  chosen,
  onClose,
  onDone,
}: {
  kind: Kind;
  title: string;
  chosen: string[];
  onClose: () => void;
  onDone: (ids: string[]) => void;
}) {
  const [ids, setIds] = useState(chosen);
  const legs = kind.options.some((one) => one.leg === "RETURN")
    ? [
        { label: "갈 때", options: kind.options.filter((one) => one.leg !== "RETURN") },
        { label: "올 때", options: kind.options.filter((one) => one.leg === "RETURN") },
      ].filter((leg) => leg.options.length > 0)
    : [{ label: null, options: kind.options }];
  return (
    <ConfirmDialog
      title={title}
      dismiss="취소"
      onClose={onClose}
      scroll
      sheet
      actions={
        <DialogAction variant="primary" onClick={() => onDone(ids)}>
          선택
        </DialogAction>
      }
    >
      {legs.map((leg) => (
        <div key={leg.label ?? "all"} className="notice-targets__list" role="group" aria-label={leg.label ?? title}>
          {leg.label ? <p className="notice-targets__leg">{leg.label}</p> : null}
          {leg.options.map((one) => (
            <label key={one.id} className="notice-targets__option">
              <input
                type="checkbox"
                checked={ids.includes(one.id)}
                onChange={(change) => setIds(change.target.checked ? [...ids, one.id] : ids.filter((id) => id !== one.id))}
              />
              <span>{one.name}</span>
              <span className="notice-targets__count">{one.memberIds.length}명</span>
            </label>
          ))}
        </div>
      ))}
    </ConfirmDialog>
  );
}

/** 회비 안 낸 사람: only with 회비 on and FINANCE_READ (the server sends no list otherwise). */
export function UnpaidChoice({ event, value, onChange }: { event: EventDetail; value: NoticePicks; onChange: (next: NoticePicks) => void }) {
  const options = useAudienceOptions(event).data;
  if (!options?.unpaidIds && !value.unpaid) return null;
  return (
    <label className="notice-form__group">
      <input type="checkbox" checked={value.unpaid} onChange={(change) => onChange({ ...value, unpaid: change.target.checked })} />
      <span>회비 안 낸 사람</span>
    </label>
  );
}

/** How many participants the picks reach, each person once. */
export function NoticeReach({ event, audience, picks }: { event: EventDetail; audience: NoticeAudienceType | null; picks: NoticePicks }) {
  const options = useAudienceOptions(event).data;
  if (!options || !hasPicks(picks)) return null;
  const all = [...(options.groups ?? []), ...(options.rides ?? []), ...(options.rooms ?? [])];
  const people = new Set<string>();
  for (const pick of picks.items) all.find((one) => one.id === pick.id)?.memberIds.forEach((id) => people.add(id));
  if (picks.unpaid) options.unpaidIds?.forEach((id) => people.add(id));
  if (audience && noticeGroups(audience).includes("LEADERS")) options.leaderIds.forEach((id) => people.add(id));
  return (
    <p className="notice-targets__reach" role="status">
      참가자 {people.size.toLocaleString("ko-KR")}명
    </p>
  );
}
