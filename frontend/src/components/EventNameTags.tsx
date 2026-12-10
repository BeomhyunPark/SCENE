import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { isApiError } from "../api/errors";
import { getNameTags, type NameTag } from "../api/nameTags";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { EventDetail } from "../api/events";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { PrintIcon } from "./Icon";
import { OperatorShell } from "./OperatorShell";
import { qrPath } from "./qrPath";
import { RetryButton } from "./RetryButton";
import "./EventHome.css";
import "./EventNameTags.css";
import "./nameTagPrint.css";

/** Tags on one A4 sheet (2 × 3). Fixed (DEC-113 결정 대기 3). */
export const TAGS_PER_SHEET = 6;

/**
 * 명찰 인쇄 (#963, DEC-113): the day before the retreat the operators print every participant's name tag from here
 * (browser print, or save as PDF). One tag: 이름 (largest), 또래, 조, 방, and the participant's arrival QR. 조·방 are the
 * latest publications'; withdrawn applications are not here. The only choice is "조 하나만". No dedicated Figma frame
 * (시안 없음): the screen follows 식수 현황's shell, buttons and tokens; the printing rules are in `nameTagPrint.css`,
 * apart from the 조별·방별 인쇄 명단's.
 */
export function EventNameTags() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <NameTagsBody event={event} spaceName={spaceName} />}</EventScreen>;
}

function NameTagsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const tags = useQuery({
    queryKey: queryKeys.nameTags(eventId),
    queryFn: ({ signal }) => getNameTags(eventId, signal),
    // The value holds every arrival QR: read it when the screen opens, keep nothing around afterwards.
    gcTime: 0,
    staleTime: 0,
  });
  const [groupId, setGroupId] = useState("");
  const data = tags.data;
  const shown = useMemo(
    () => (data ? (groupId ? data.items.filter((item) => item.group?.groupId === groupId) : data.items) : []),
    [data, groupId],
  );
  const sheets = useMemo(() => chunk(shown, TAGS_PER_SHEET), [shown]);

  return (
    <OperatorShell
      title="명찰 인쇄"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventHref}
      framed
      wide
      leading={<BackLink to={`${eventHref}/participants`} label="참가 현황" />}
    >
      <div className="event-home name-tags">
        {tags.isPending ? <p role="status">불러오는 중이에요.</p> : null}
        {tags.isError ? (
          <section className="name-tags__notice">
            <p role="alert">{errorText(tags.error)}</p>
            {isApiError(tags.error) && (tags.error.status === 403 || tags.error.status === 404) ? null : (
              <RetryButton onClick={() => reloadQuery(tags)}>다시 시도</RetryButton>
            )}
          </section>
        ) : null}
        {data ? (
          <>
            <div className="name-tags__bar">
              <select
                className="name-tags__select"
                aria-label="조"
                value={groupId}
                onChange={(event) => setGroupId(event.target.value)}
              >
                <option value="">전체 조</option>
                {data.groups.map((group) => (
                  <option key={group.groupId} value={group.groupId}>
                    {group.name} {group.count}명
                  </option>
                ))}
              </select>
              <span className="name-tags__count">{shown.length}장</span>
              <Button
                type="button"
                variant="primary"
                size={40}
                disabled={shown.length === 0}
                onClick={() => window.print()}
              >
                <PrintIcon />
                인쇄
              </Button>
            </div>
            {shown.length === 0 ? <p className="name-tags__empty">인쇄할 참가자가 없어요.</p> : null}
            <div className="name-tags__sheets">
              {sheets.map((sheet, index) => (
                <section key={index} className="name-tags__sheet" aria-label={`${index + 1}쪽`}>
                  {sheet.map((tag) => (
                    <Tag key={tag.participantId} tag={tag} />
                  ))}
                </section>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </OperatorShell>
  );
}

function Tag({ tag }: { tag: NameTag }) {
  const { size, d } = qrPath(tag.code);
  return (
    <article className="name-tag" aria-label={`${tag.name} 명찰`}>
      <div className="name-tag__text">
        <h2 className="name-tag__name">{tag.name}</h2>
        <dl className="name-tag__facts">
          {tag.cohort ? <Fact label="또래" value={tag.cohort} /> : null}
          {tag.group ? <Fact label="조" value={tag.group.name} /> : null}
          {tag.room ? <Fact label="방" value={tag.room.name} /> : null}
        </dl>
      </div>
      <svg
        className="name-tag__qr"
        role="img"
        aria-label={`${tag.name} 도착 QR`}
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width={size} height={size} fill="#ffffff" />
        <path d={d} fill="#000000" />
      </svg>
    </article>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="name-tag__fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

function errorText(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 403) return "명찰을 인쇄할 권한이 없어요. 행사 Owner에게 요청해 주세요.";
    if (error.status === 404) return "명찰을 만들 수 없어요. 서버 설정을 확인해 주세요.";
  }
  return "명찰을 불러오지 못했어요.";
}
