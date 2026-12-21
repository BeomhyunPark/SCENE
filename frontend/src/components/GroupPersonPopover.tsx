import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { getGroupContact, type AttendanceSlot, type BoardParticipant, type Group } from "../api/groups";
import { queryKeys } from "../api/queryKeys";
import { ApplicantLink } from "./ApplicantLink";
import { AttendanceBar } from "./GroupAttendance";
import { ATTENDANCE_LABEL, groupName, slotRunsText } from "./groupBoardView";
import { CloseIcon } from "./Icon";
import "./GroupPersonPopover.css";
import { useSay } from "./eventWordsContext";

/**
 * 간단히 보기에서 누른 사람의 인적사항 (#956). Figma 참가자 상세 Drawer(272:953)의 머리(이름 굵게, 또래·성별
 * 한 줄, 상태 pill)와 라벨·값 줄을 작게 줄였다. 편성판이 가진 것에 더해 연락처만 창을 열 때 그 한 사람 것을
 * 묻는다(편성판은 전화를 싣지 않는다). 연락처를 볼 권한이 없으면 묻지 않고 줄도 없다. 불러오는 중에는 그 줄만
 * "…", 실패하거나 번호가 없으면 줄을 뺀다. 누른 이름 옆에 뜨고, Esc·바깥 누르기·닫기로 닫히며 닫으면 누른 이름으로 돌아간다.
 */
export function PersonPopover({
  eventId,
  mayReadContact,
  person,
  groups,
  slots,
  anchor,
  onClose,
}: {
  eventId: string;
  mayReadContact: boolean;
  person: BoardParticipant;
  groups: Group[];
  slots: AttendanceSlot[] | null;
  anchor: HTMLElement;
  onClose: () => void;
}) {
  const t = useSay();
  const contact = useQuery({
    queryKey: queryKeys.groupContact(eventId, person.participantId),
    queryFn: ({ signal }) => getGroupContact(eventId, person.participantId, signal),
    enabled: mayReadContact,
    retry: false,
    // 같은 사람을 다시 열 때마다 서버가 감사 기록을 남기지 않게 잠시 그대로 쓴다.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const phone = contact.data?.phone ?? null;
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = anchor.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const gap = 8;
    const room = document.documentElement.clientWidth;
    // 휴대폰 하단 메뉴 막대: 창이 그 위로 겹치지 않게 아래쪽 한계를 올린다.
    const navSpace = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--operator-bottom-nav-space")) || 0;
    const floor = window.innerHeight - navSpace - gap;
    let left = rect.right + gap;
    let top = Math.max(gap, Math.min(rect.top, floor - height));
    if (left + width > room - gap) {
      left = rect.left - width - gap;
      if (left < gap) {
        // 옆에 둘 자리가 없으면(휴대폰) 이름 아래, 모자라면 위에 띄워 이름이 가려지지 않게 한다.
        left = Math.max(gap, Math.min(rect.left, room - width - gap));
        if (rect.bottom + gap + height <= floor) top = rect.bottom + gap;
        else top = Math.max(gap, rect.top - gap - height);
      }
    }
    setPlace({ left: left + window.scrollX, top: top + window.scrollY });
  }, [anchor, person.participantId, contact.isPending, phone]);

  useEffect(() => {
    panelRef.current?.focus();
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchor.contains(target)) return;
      onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      if (anchor.isConnected) anchor.focus();
    };
  }, [anchor]);

  const role = person.leader ? t`조장` : person.deputy ? t`부조장` : null;
  const where = person.groupId === null ? "미배정" : [groupName(groups, person.groupId), role].filter(Boolean).join(" · ");
  const belong = [person.middleGroup, person.cell].filter(Boolean).join(" · ");
  const sub = [person.cohort, person.gender?.label].filter(Boolean).join(" · ");
  const titleId = `person-${person.participantId}`;
  return createPortal(
    <div
      ref={panelRef}
      className="event-groups__person"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={place ? { left: place.left, top: place.top } : { visibility: "hidden" }}
    >
      <div className="event-groups__person-head">
        <h2 id={titleId} className="event-groups__person-name">
          {person.name}
        </h2>
        <button type="button" className="event-groups__toast-close" aria-label="닫기" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      </div>
      {sub ? <p className="event-groups__person-sub">{sub}</p> : null}
      <div className="event-groups__person-pills">
        <span className={`event-groups__pill event-groups__pill--${person.attendance.toLowerCase()}`}>{t(ATTENDANCE_LABEL[person.attendance])}</span>
        {person.newcomer ? <span className="event-groups__newcomer">새가족</span> : null}
      </div>
      <dl className="event-groups__person-facts">
        <div>
          <dt>{t`조 배정`}</dt>
          <dd>{where}</dd>
        </div>
        {belong ? (
          <div>
            <dt>소속</dt>
            <dd>{belong}</dd>
          </div>
        ) : null}
        {mayReadContact && (contact.isPending || phone) ? (
          <div>
            <dt>연락처</dt>
            <dd aria-busy={contact.isPending || undefined}>
              {phone ? (
                <a className="event-groups__person-phone" href={`tel:${phone.replace(/[^0-9+]/g, "")}`}>
                  {phone}
                </a>
              ) : (
                <span className="event-groups__person-pending">…</span>
              )}
            </dd>
          </div>
        ) : null}
        {slots && slots.length > 0 ? (
          <div>
            <dt>참석 범위</dt>
            <dd className="event-groups__person-slots">
              <AttendanceBar slots={slots} person={person} />
              {person.attendance !== "FULL" && person.slotIds ? (
                <span className="event-groups__person-runs">{slotRunsText(slots, person.slotIds).replace(/^참석 /, "")}</span>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
      {person.applicationId ? (
        <p className="event-groups__person-foot">
          <ApplicantLink applicationId={person.applicationId} className="event-groups__person-link">
            신청 보기
          </ApplicantLink>
        </p>
      ) : null}
    </div>,
    document.body,
  );
}
