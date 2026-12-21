import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getNameTagAiAvailable, getNameTagTemplate, saveNameTagTemplate, type StoredTemplate } from "../api/nameTagTemplate";
import { getNameTags, type NameTag } from "../api/nameTags";
import { reloadQuery } from "../api/queryClient";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { getPublishedSchedule } from "../api/schedule";
import { NameTagAiTools } from "../nameTag/NameTagAiTools";
import { NameTagCard } from "../nameTag/NameTagCard";
import { NameTagEditor } from "../nameTag/NameTagEditor";
import { NameTagPrintSheets, type PrintTag } from "../nameTag/NameTagPrintSheets";
import { gridFor } from "../nameTag/printLayout";
import { SAMPLE_TAG, emptyTemplate, valuesOf, type SideKey, type Template } from "../nameTag/template";
import { timetableFrom } from "../nameTag/timetableLayout";
import { useTemplateHistory } from "../nameTag/useTemplateHistory";
import "../nameTag/fonts";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { ChevronLeftIcon, ChevronRightIcon, PrintIcon } from "./Icon";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { SegmentedControl } from "./SegmentedControl";
import { Switch } from "./Switch";
import { Select } from "./Select";
import "./EventHome.css";
import "./EventNameTags.css";
import { sentenceLines } from "./sentenceLines";

/** Editing needs room for three columns; below this width the screen offers the preview and the print only. */
const DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * 명찰 (#990, replaces the fixed layout of #963; DEC-119 Follow-up): before the retreat the operators design the tag
 * (front and back) and print every participant's tag at once, double-sided. The template is saved per event with a
 * version; names, 조 and 조장·부조장 come from `GET …/name-tags` and fill the variables when it draws. No Figma frame:
 * the user's reference tag is the target, the editor follows SCENE tokens and components.
 */
export function EventNameTags() {
  const { eventId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <NameTagsBody event={event} spaceName={spaceName ?? event.spaceName} />}</EventScreen>;
}

function NameTagsBody({ event, spaceName }: { event: EventDetail; spaceName: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const tags = useQuery({ queryKey: queryKeys.nameTags(eventId), queryFn: ({ signal }) => getNameTags(eventId, signal), gcTime: 0, staleTime: 0 });
  const stored = useQuery({ queryKey: queryKeys.nameTagTemplate(eventId), queryFn: ({ signal }) => getNameTagTemplate(eventId, signal), staleTime: Infinity });
  const blocking = tags.error ?? stored.error;
  return (
    <OperatorShell title="명찰" spaceName={spaceName} eventName={event.name} eventHref={eventHref} framed wide leading={<BackLink to={`${eventHref}/participants`} label="참가 현황" />}>
      <div className="event-home name-tags ntp-print-root">
        {blocking ? (
          <section className="name-tags__notice ntp-no-print">
            <p role="alert">{sentenceLines(errorText(blocking))}</p>
            {isApiError(blocking) && (blocking.status === 403 || blocking.status === 404) ? null : (
              <RetryButton onClick={() => (tags.error ? reloadQuery(tags) : reloadQuery(stored))}>다시 시도</RetryButton>
            )}
          </section>
        ) : !tags.data || !stored.data ? (
          <p role="status">불러오는 중이에요.</p>
        ) : (
          <Workspace event={event} spaceName={spaceName} tags={tags.data.items} groups={tags.data.groups} stored={stored.data} />
        )}
      </div>
    </OperatorShell>
  );
}

function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(DESKTOP_QUERY).matches : true));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(list.matches);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "conflict" } | { kind: "failed"; text: string };

function Workspace({
  event,
  spaceName,
  tags,
  groups,
  stored,
}: {
  event: EventDetail;
  spaceName: string;
  tags: NameTag[];
  groups: { groupId: string; name: string; count: number }[];
  stored: StoredTemplate;
}) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const desktop = useDesktop();
  const history = useTemplateHistory(stored.template ?? emptyTemplate());
  const [version, setVersion] = useState(stored.version);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(stored.template ?? emptyTemplate()));
  const [mode, setMode] = useState<"edit" | "print">("edit");
  const [side, setSide] = useState<SideKey>("front");
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [aiNote, setAiNote] = useState(false);
  const template = history.template;
  const dirty = JSON.stringify(template) !== savedJson;

  const schedule = useQuery({ queryKey: [...queryKeys.scheduleBoard(eventId), "published"], queryFn: ({ signal }) => getPublishedSchedule(eventId, signal), retry: false });
  const timetable = useMemo(() => timetableFrom(schedule.data), [schedule.data]);
  const ai = useQuery({ queryKey: queryKeys.nameTagAi, queryFn: ({ signal }) => getNameTagAiAvailable(signal), retry: false, staleTime: 60_000 });

  const [index, setIndex] = useState(0);
  const current = tags[Math.min(index, tags.length - 1)] ?? null;
  const values = valuesOf(current ?? SAMPLE_TAG, event.name, spaceName);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onSave = async () => {
    setSave({ kind: "saving" });
    try {
      const next = await saveNameTagTemplate(eventId, template, version);
      setVersion(next.version);
      setSavedJson(JSON.stringify(template));
      queryClient.setQueryData(queryKeys.nameTagTemplate(eventId), next);
      setSave({ kind: "saved" });
      setAiNote(false);
    } catch (error) {
      if (isApiError(error, "CONCURRENT_MODIFICATION")) setSave({ kind: "conflict" });
      else if (isApiError(error, "EVENT_ARCHIVED")) setSave({ kind: "failed", text: "보관한 행사라 저장할 수 없어요." });
      else if (isApiError(error, "VALIDATION_FAILED")) setSave({ kind: "failed", text: "저장할 수 없는 값이 있어요. 변수와 이미지 크기를 확인해 주세요." });
      else setSave({ kind: "failed", text: "저장하지 못했어요." });
    }
  };

  const reload = async () => {
    const fresh = await queryClient.fetchQuery({ queryKey: queryKeys.nameTagTemplate(eventId), queryFn: ({ signal }) => getNameTagTemplate(eventId, signal), staleTime: 0 });
    const next = fresh.template ?? emptyTemplate();
    history.reset(next);
    setVersion(fresh.version);
    setSavedJson(JSON.stringify(next));
    setSave({ kind: "idle" });
  };

  const flipper = (
    <PreviewFlipper
      tags={tags}
      index={Math.min(index, Math.max(0, tags.length - 1))}
      onIndex={setIndex}
    />
  );

  const editing = desktop && mode === "edit";

  return (
    <>
      <div className="name-tags__bar ntp-no-print">
        {desktop ? (
          <SegmentedControl<"edit" | "print">
            label="보기"
            value={mode}
            onChange={setMode}
            options={[
              { value: "edit", label: "편집" },
              { value: "print", label: "인쇄" },
            ]}
          />
        ) : (
          <p className="name-tags__hint">편집은 큰 화면에서 할 수 있어요.</p>
        )}
        <span className="name-tags__spacer" />
        {desktop ? <SaveStatus state={save} dirty={dirty} onReload={() => void reload()} /> : null}
        {desktop ? (
          <Button type="button" variant={editing ? "primary" : "secondary"} size={40} disabled={!dirty || save.kind === "saving"} loading={save.kind === "saving"} onClick={() => void onSave()}>
            저장
          </Button>
        ) : null}
      </div>
      {aiNote && editing ? (
        <p className="name-tags__ai-note ntp-no-print" role="status">
          {sentenceLines("AI 초안을 열었어요. 확인하고 저장해 주세요.")}
        </p>
      ) : null}
      {editing ? (
        <NameTagEditor
          history={history}
          side={side}
          onSide={setSide}
          values={values}
          timetable={timetable}
          preview={flipper}
          aiTools={
            <NameTagAiTools
              eventId={eventId}
              available={ai.data === true}
              card={template.card}
              values={values}
              timetable={timetable}
              onDraft={(draft: Template) => {
                history.change(draft);
                setSide("front");
                setAiNote(true);
              }}
            />
          }
        />
      ) : (
        <PrintView template={template} tags={tags} groups={groups} event={event} spaceName={spaceName} timetable={timetable} preview={desktop ? null : flipper} values={values} />
      )}
    </>
  );
}

function SaveStatus({ state, dirty, onReload }: { state: SaveState; dirty: boolean; onReload: () => void }) {
  if (state.kind === "conflict") {
    return (
      <span className="name-tags__status name-tags__status--error" role="alert">
        다른 운영자가 먼저 저장했어요.{" "}
        <button type="button" className="scene-press scene-press--text name-tags__link" onClick={onReload}>
          다시 불러오기
        </button>
      </span>
    );
  }
  if (state.kind === "failed") {
    return (
      <span className="name-tags__status name-tags__status--error" role="alert">
        {sentenceLines(state.text)}
      </span>
    );
  }
  if (dirty) return <span className="name-tags__status">저장 안 됨</span>;
  if (state.kind === "saved") return <span className="name-tags__status" role="status">저장했어요</span>;
  return null;
}

function PreviewFlipper({ tags, index, onIndex }: { tags: NameTag[]; index: number; onIndex: (index: number) => void }) {
  if (tags.length === 0) return <p className="name-tags__flip name-tags__muted ntp-no-print">참가자가 없어 예시 이름으로 보여요.</p>;
  const tag = tags[index];
  return (
    <div className="name-tags__flip ntp-no-print" aria-label="미리보기 참가자">
      <Button type="button" variant="tertiary" size={32} aria-label="이전 참가자" disabled={index === 0} onClick={() => onIndex(index - 1)}>
        <ChevronLeftIcon />
      </Button>
      <span className="name-tags__who">
        {tag.name}
        <span className="name-tags__muted">
          {" "}
          {index + 1}/{tags.length}
        </span>
      </span>
      <Button type="button" variant="tertiary" size={32} aria-label="다음 참가자" disabled={index >= tags.length - 1} onClick={() => onIndex(index + 1)}>
        <ChevronRightIcon />
      </Button>
    </div>
  );
}

type Order = "group" | "name";

function PrintView({
  template,
  tags,
  groups,
  event,
  spaceName,
  timetable,
  preview,
  values,
}: {
  template: Template;
  tags: NameTag[];
  groups: { groupId: string; name: string; count: number }[];
  event: EventDetail;
  spaceName: string;
  timetable: ReturnType<typeof timetableFrom>;
  preview: ReactNode;
  values: ReturnType<typeof valuesOf>;
}) {
  const [duplex, setDuplex] = useState<"front" | "both">("both");
  const [groupId, setGroupId] = useState("");
  const [order, setOrder] = useState<Order>("group");
  const [guides, setGuides] = useState(true);
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(event.eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(event.eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  // 신청이 없을 때 "참가 신청 준비"로 안내한다: 신청서를 고칠 권한이 있고 행사가 끝나기 전일 때만.
  const mayStartApplications =
    (permissions.data?.effective.includes("FORM_WRITE") ?? false) && event.lifecycleStatus !== "ENDED" && event.lifecycleStatus !== "ARCHIVED";
  const shown = useMemo<PrintTag[]>(() => {
    const list = groupId ? tags.filter((tag) => tag.group?.groupId === groupId) : [...tags];
    if (order === "name") list.sort((a, b) => a.name.localeCompare(b.name, "ko") || a.participantId.localeCompare(b.participantId));
    return list.map((tag) => ({ key: tag.participantId, values: valuesOf(tag, event.name, spaceName) }));
  }, [tags, groupId, order, event.name, spaceName]);
  const perPage = gridFor(template.card).perPage;
  const sheets = Math.ceil(shown.length / perPage);
  return (
    <div className="name-tags__print">
      {preview ? (
        <div className="name-tags__preview ntp-no-print">
          <div className="name-tags__preview-cards">
            <MiniCard template={template} side="front" values={values} timetable={timetable} />
            <MiniCard template={template} side="back" values={values} timetable={timetable} />
          </div>
          {preview}
        </div>
      ) : null}
      <div className="name-tags__options ntp-no-print">
        <SegmentedControl<"front" | "both">
          label="인쇄 면"
          value={duplex}
          onChange={setDuplex}
          options={[
            { value: "both", label: "앞뒷면" },
            { value: "front", label: "앞면만" },
          ]}
        />
        <Select
          aria-label="조"
          className="name-tags__select"
          value={groupId}
          onChange={setGroupId}
          options={[{ value: "", label: "전체 조" }, ...groups.map((group) => ({ value: group.groupId, label: `${group.name} ${group.count}명` }))]}
        />
        <Select
          aria-label="정렬"
          className="name-tags__select"
          value={order}
          onChange={(value) => setOrder(value as Order)}
          options={[
            { value: "group", label: "조별" },
            { value: "name", label: "이름순" },
          ]}
        />
        <Switch checked={guides} onChange={setGuides} label="자르는 선" aria-label="자르는 선" size="s" />
        <span className="name-tags__count">
          {shown.length}장 · A4 {duplex === "both" ? sheets * 2 : sheets}쪽
        </span>
        <Button type="button" variant="primary" size={40} disabled={shown.length === 0} onClick={() => void printWhenFontsReady()}>
          <PrintIcon />
          인쇄
        </Button>
      </div>
      {duplex === "both" ? <p className="name-tags__muted ntp-no-print">양면 인쇄는 '긴 쪽 넘김'으로 설정해 주세요.</p> : null}
      {shown.length === 0 ? (
        <p className="name-tags__muted ntp-no-print">
          {tags.length === 0 ? "아직 신청한 사람이 없어요." : "인쇄할 참가자가 없어요."}
          {tags.length === 0 && mayStartApplications ? (
            <>
              {" "}
              <br />
              <Link className="scene-press scene-press--text" to={`/events/${event.eventId}/participants/setup`}>
                참가 신청 준비
              </Link>
              에서 신청을 열어 보세요.
            </>
          ) : null}
        </p>
      ) : null}
      <NameTagPrintSheets template={template} tags={shown} duplex={duplex === "both"} timetable={timetable} cutGuides={guides} />
    </div>
  );
}

function MiniCard({ template, side, values, timetable }: { template: Template; side: SideKey; values: ReturnType<typeof valuesOf>; timetable: ReturnType<typeof timetableFrom> }) {
  const scale = 0.62;
  return (
    <div className="name-tags__mini" style={{ width: `${template.card.widthMm * scale}mm`, height: `${template.card.heightMm * scale}mm` }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <NameTagCard template={template} side={template[side]} values={values} timetable={timetable} label={side === "front" ? "앞면 미리보기" : "뒷면 미리보기"} />
      </div>
    </div>
  );
}

/** The fitted names are measured with the web fonts; print after they are in. */
async function printWhenFontsReady() {
  try {
    await document.fonts?.ready;
  } catch {
    // print anyway
  }
  window.print();
}

function errorText(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 403) return "명찰을 만들 권한이 없어요. 행사 Owner에게 요청해 주세요.";
    if (error.status === 404) return "명찰을 불러오지 못했어요.";
  }
  return "명찰을 불러오지 못했어요.";
}
