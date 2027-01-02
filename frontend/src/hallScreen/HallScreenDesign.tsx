import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { EventDetail } from "../api/events";
import { getEventDesign, saveEventDesign, type StoredDesign } from "../api/eventDesigns";
import { getHallScreen } from "../api/hallScreen";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { EventScreen } from "../components/EventScreen";
import { ClockIcon } from "../components/Icon";
import { OperatorShell } from "../components/OperatorShell";
import { RetryButton } from "../components/RetryButton";
import { useScheduleWrite } from "../components/scheduleAccess";
import { useWideTimetable } from "../components/useWideTimetable";
import { NameTagEditor, type EditorProfile } from "../nameTag/NameTagEditor";
import { parseTemplate, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { SaveStatus } from "../nameTag/SaveStatus";
import { useDesignDraft } from "../nameTag/useDesignDraft";
import "../nameTag/fonts";
import "../components/EventHome.css";
import "../components/EventNameTags.css";
import { HALL_KIND, HALL_VARIABLES, hallTemplate, hallValues, sampleHall, type HallWords } from "./hallDesign";

const PROFILE: EditorProfile = {
  name: "큰 화면",
  valuesLabel: "집회 정보",
  valuesIcon: <ClockIcon />,
  variables: HALL_VARIABLES,
  ink: "#ffffff",
  twoSided: false,
  sizes: false,
  units: false,
  safeArea: false,
  timetable: false,
};

/** The count the design is laid out with: four digits, as in the last hour. */
const SAMPLE_LEFT_MS = (12 * 60 + 34) * 1000;
const NO_TIMETABLE = timetableFrom(undefined);

/**
 * 큰 화면 디자인 (DEC-186): the name tag's editor (#990) on the hall's screen. One design for every 집회 of the event, so it
 * opens from a 집회's screen and from 디자인, where no 집회 is needed: it then shows a sample one.
 */
export function HallScreenDesign() {
  const { eventId = "", itemId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <DesignBody event={event} spaceName={spaceName ?? event.spaceName} itemId={itemId} />}</EventScreen>;
}

function DesignBody({ event, spaceName, itemId }: { event: EventDetail; spaceName: string; itemId: string }) {
  const eventId = event.eventId;
  const { mayWrite, pending } = useScheduleWrite(eventId);
  const wide = useWideTimetable();
  const screen = useQuery({ queryKey: queryKeys.hallScreen(eventId, itemId), queryFn: ({ signal }) => getHallScreen(eventId, itemId, signal), enabled: itemId !== "" });
  const shown = itemId === "" ? sampleHall(event.name, spaceName) : screen.data;
  const stored = useQuery({ queryKey: queryKeys.eventDesign(eventId, HALL_KIND), queryFn: ({ signal }) => getEventDesign(eventId, HALL_KIND, parseTemplate, signal), refetchOnMount: "always", staleTime: Infinity });
  const failed = screen.isError && !screen.data ? screen : stored.isError && !stored.data ? stored : null;
  return (
    <OperatorShell
      title="큰 화면 디자인"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      wide
      leading={itemId === "" ? <BackLink to={`/events/${eventId}/design`} label="디자인" /> : <BackLink to={`/events/${eventId}/schedule/${itemId}/screen`} label="큰 화면" />}
    >
      <div className="event-home name-tags">
        {!wide ? (
          <p className="name-tags__hint">디자인은 PC에서 바꿀 수 있어요.</p>
        ) : failed ? (
          <section className="name-tags__notice">
            <p role="alert">디자인을 불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(failed)}>다시 시도</RetryButton>
          </section>
        ) : !shown || !stored.data || !stored.isFetchedAfterMount || pending ? (
          <p role="status">불러오는 중이에요.</p>
        ) : !mayWrite ? (
          <p role="alert">디자인을 바꿀 권한이 없어요.</p>
        ) : (
          <Workspace event={event} screen={shown} stored={stored.data} />
        )}
      </div>
    </OperatorShell>
  );
}

function Workspace({ event, screen, stored }: { event: EventDetail; screen: HallWords; stored: StoredDesign<Template> }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const queryKey = queryKeys.eventDesign(eventId, HALL_KIND);
  const draft = useDesignDraft({
    stored: { template: stored.document, version: stored.version },
    first: hallTemplate,
    write: async (template, version) => {
      const saved = await saveEventDesign(eventId, HALL_KIND, template, version, parseTemplate);
      queryClient.setQueryData(queryKey, saved);
      return saved;
    },
    read: async () => {
      const fresh = await queryClient.fetchQuery({ queryKey, queryFn: ({ signal }) => getEventDesign(eventId, HALL_KIND, parseTemplate, signal), staleTime: 0 });
      return { template: fresh.document, version: fresh.version };
    },
  });
  const saving = draft.state.kind === "saving";
  return (
    <>
      <div className="name-tags__bar">
        <Button type="button" variant="tertiary" size={40} onClick={() => draft.history.change(hallTemplate())}>
          기본 디자인으로
        </Button>
        <span className="name-tags__spacer" />
        <SaveStatus draft={draft} />
        <Button type="button" variant="primary" size={40} disabled={!draft.dirty || saving} loading={saving} onClick={() => void draft.save()}>
          저장
        </Button>
      </div>
      <NameTagEditor history={draft.history} side="front" onSide={() => undefined} values={hallValues(screen, SAMPLE_LEFT_MS)} timetable={NO_TIMETABLE} profile={PROFILE} />
    </>
  );
}
