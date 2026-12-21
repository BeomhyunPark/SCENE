import { useState } from "react";
import type { RosterItem } from "../api/checkIns";
import { NO_GROUP, pendingFor, type GroupStat } from "./fieldGroupStats";
import { Button } from "./Button";
import { FieldRosterRow, type RowPick } from "./FieldRosterRow";
import { participantLabel } from "./participantLabel";
import type { PendingRequest } from "./useCheckInQueue";
import { useSay } from "./eventWordsContext";

/** How many 미도착 names a closed group shows before "외 n명". */
const MISSING_SHOWN = 5;
/**
 * 조별 현황 (#288, DEC-071·DEC-072): one card per published group with 도착 n / 전체 m, the leaders and the
 * people not arrived. Opening a card lists its members with the same check-in·cancel·retry row as the
 * 전체 list. No dedicated Figma frame; the cards follow the OM01 participant item (radius 10, 13/14 padding,
 * 12px meta) and its pill chip. Copy is a draft.
 */
export function FieldGroups({
  stats,
  pendingByTarget,
  disabled,
  onCheckIn,
  onCancel,
  onRetry,
  selectedId,
  onSelect,
  mode,
  pick,
}: {
  stats: GroupStat[];
  /** 여러 명 (DEC-135): rows as check boxes, and "조 전체" in an open group. */
  pick?: { of: (item: RosterItem) => RowPick; onMany: (items: RosterItem[]) => void };
  /** 귀가 (#964): the rows' buttons record departures. */
  mode?: import("./fieldState").DeskMode;
  pendingByTarget: Map<string, PendingRequest>;
  disabled: boolean;
  onCheckIn: (item: RosterItem) => void;
  onCancel: (item: RosterItem) => void;
  onRetry: (request: PendingRequest) => void;
  /** Desktop (TL01): the participant in the detail panel. */
  selectedId?: string | null;
  onSelect?: (item: RosterItem) => void;
}) {
  const t = useSay();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const groupsWithMissing = stats.filter((group) => group.key !== NO_GROUP && group.missing.length > 0).length;
  const groupCount = stats.filter((group) => group.key !== NO_GROUP).length;

  function toggle(key: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <>
      <p className="event-field__muted field-groups__summary">
        {groupCount.toLocaleString("ko-KR")}{t`개 조 중`} {groupsWithMissing.toLocaleString("ko-KR")}{t`개 조에 미도착이 있어요.`}
      </p>
      <ul className="field-groups" aria-label={t`조별 체크인 현황`}>
        {stats.map((group) => {
          const expanded = open.has(group.key);
          const panelId = `field-group-${group.key}`;
          const complete = group.missing.length === 0 && group.expected === 0;
          const shown = group.missing.slice(0, MISSING_SHOWN).map(participantLabel).join(", ");
          const more = group.missing.length - MISSING_SHOWN;
          return (
            <li key={group.key} className="field-groups__group">
              <button
                type="button"
                className="field-groups__head scene-press scene-press--row scene-press--inset"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => toggle(group.key)}
              >
                <span className="field-groups__title">
                  <span className="field-groups__name">{group.name}</span>
                  <span className={complete ? "event-field__badge event-field__badge--done" : "event-field__badge"}>
                    도착 {group.arrived.toLocaleString("ko-KR")} / {group.members.length.toLocaleString("ko-KR")}
                  </span>
                </span>
                {group.leaders.length > 0 ? (
                  <span className="field-groups__line">{t`조장`} {group.leaders.join(", ")}</span>
                ) : group.key !== NO_GROUP ? (
                  <span className="field-groups__line">{t`조장 없음`}</span>
                ) : null}
                <span className={group.missing.length === 0 ? "field-groups__line" : "field-groups__line field-groups__missing"}>
                  {group.missing.length > 0
                    ? `미도착 ${shown}${more > 0 ? ` 외 ${more.toLocaleString("ko-KR")}명` : ""}`
                    : group.expected > 0
                      ? `도착 예정 ${group.expected.toLocaleString("ko-KR")}명`
                      : "모두 도착했어요"}
                </span>
                <span className="field-groups__toggle" aria-hidden="true">
                  {expanded ? "접기" : t`조원 보기`}
                </span>
              </button>
              {expanded ? (
                <ul className="event-field__list field-groups__members" id={panelId} aria-label={t`${group.name} 조원`}>
                  {pick ? (
                    <li className="field-groups__pick-all">
                      <Button
                        type="button"
                        variant="tertiary"
                        size={32}
                        aria-label={t`${group.name} 조 전체 선택`}
                        onClick={() => pick.onMany(group.members.map(({ item }) => item))}
                      >
                        {t`조 전체`}
                      </Button>
                    </li>
                  ) : null}
                  {group.members.map(({ item, leader, deputy }) => {
                    const request = pendingFor(item, pendingByTarget);
                    return (
                      <FieldRosterRow
                        key={item.participantId}
                        item={item}
                        note={leader ? t`조장` : deputy ? t`부조장` : undefined}
                        disabled={disabled}
                        request={request}
                        onCheckIn={() => onCheckIn(item)}
                        onCancel={() => onCancel(item)}
                        onRetry={() => request && onRetry(request)}
                        selected={onSelect && !pick ? selectedId === item.participantId : undefined}
                        onSelect={onSelect && !pick ? () => onSelect(item) : undefined}
                        mode={mode}
                        pick={pick?.of(item)}
                      />
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
