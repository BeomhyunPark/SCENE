import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { BackLink } from "./BackLink";
import calendarCheck from "../assets/event-home/calendar-check.svg";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import type { FieldInput, FormDetail, FormField, FormSetup } from "../api/forms";
import {
  addField,
  createForm,
  deleteField,
  getForm,
  listForms,
  putSetup,
  reorderFields,
  setAccepting,
  setPeriod,
  updateField,
} from "../api/forms";
import { conflictReason } from "../api/schedule";
import { getMyPermissions } from "../api/operators";
import { EventDatesInline } from "./EventDatesInline";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { ChevronDownIcon, ChevronUpIcon } from "./Icon";
import { IconButton, IconButtonGroup } from "./IconButton";
import { Button } from "./Button";
import { EditsSwitch } from "./EditsSwitch";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { EventSettingsLink } from "./EventSettingsLink";
import { OperatorShell } from "./OperatorShell";
import { RegistrationPeriod } from "./RegistrationPeriod";
import { formatPeriodTime, pastEndDate } from "./registrationPeriod";
import { eventTimeZone } from "./eventTimeZone";
import { Switch } from "./Switch";
import { RowMenu } from "./RowMenu";
import { CompletionNoticeEditor } from "./formBuilder/CompletionNoticeEditor";
import { FormPreview } from "./formBuilder/FormPreview";
import { QuestionEditor } from "./formBuilder/QuestionEditor";
import { SetupCard } from "./formBuilder/SetupCard";
import { WordingEditor } from "./formBuilder/WordingEditor";
import { bundlesFor, missingQuestions, type QuestionBundle } from "./formBuilder/questionBundles";
import {
  TYPE_LABELS,
  conditionSummary,
  draftFromField,
  emptyDraft,
  isConditionTarget,
  toInput,
  type QuestionDraft,
} from "./formBuilder/questionDraft";
import { eventContext } from "./eventFormat";
import "./EventHome.css";
import "./EventRegistrationSetup.css";
import "./formBuilder/QuestionEditor.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

const LENGTH_COPY = "질문을 1–200자로 써 주세요.";
const LOCKED_COPY = "신청이 들어와서 질문 유형, 보기 삭제, 표시 조건은 바꿀 수 없어요. 필요 없는 질문은 숨겨 주세요.";
const CONDITION_COPY = "표시 조건은 앞에 있는 선택형·예/아니요 질문만 가리킬 수 있어요.";

export function EventRegistrationSetup() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <SetupBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

/** setTimeout stops working past 2^31 ms (about 24 days); a farther time is picked up on the next visit. */
const MAX_TIMER_DELAY = 2 ** 31 - 1;

function SetupBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const queryClient = useQueryClient();
  const eventId = event.eventId;
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const forms = useQuery({
    queryKey: queryKeys.forms(eventId, 0),
    queryFn: () => listForms(eventId, { page: 0, size: 50 }),
  });
  const formId = forms.data?.items[0]?.formId ?? "";
  const form = useQuery({
    queryKey: queryKeys.form(eventId, formId),
    queryFn: () => getForm(eventId, formId),
    enabled: formId.length > 0,
  });
  // The page stays open past the reserved time (#696): read the form once more when the opening
  // (or closing) time arrives so the state text and button follow the server, not the stale copy.
  const { registration, opensAt, closesAt } = form.data ?? {};
  const refetchForm = form.refetch;
  useEffect(() => {
    const boundary = registration === "SCHEDULED" ? opensAt : registration === "OPEN" ? closesAt : null;
    if (!boundary) return;
    // A little past the time, so the server has crossed it too.
    const delay = new Date(boundary).getTime() - Date.now() + 1000;
    if (!(delay > 0) || delay > MAX_TIMER_DELAY) return;
    const timer = window.setTimeout(() => void refetchForm(), delay);
    return () => window.clearTimeout(timer);
  }, [registration, opensAt, closesAt, refetchForm]);
  const canWrite = permissions.data?.effective.includes("FORM_WRITE") ?? false;
  const ended = event.lifecycleStatus === "ENDED" || event.lifecycleStatus === "ARCHIVED";
  // The server refuses question and setup edits once the event is ended or archived (#802).
  const canEdit = canWrite && !ended;
  // DEC-109: past the last day the server takes no applications or edits, though the event still runs.
  // DEC-131: the event's own zone decides its days and shows its times.
  const timeZone = eventTimeZone(event);
  const pastEnd = !ended && pastEndDate(event.endDate, new Date(), timeZone);
  const closedByEvent = ended || pastEnd;
  // #907: the period locks once an application is in, so it is set before applications open. A form
  // that is open already (it took applications without dates) is not closed by this.
  const mustSetDates = !event.startDate || !event.endDate;
  const needsDates = mustSetDates && form.data?.registration === "CLOSED" && !closedByEvent;
  const allFields = [...(form.data?.fields ?? [])].sort((left, right) => left.position - right.position);
  // A generated question the setup turned off stays stored but is not listed (DEC-070).
  const fields = allFields.filter((field) => field.presetActive !== false);
  const cohort = allFields.find((field) => field.systemKey === "COHORT");
  const locked = form.data?.locked ?? false;
  const [editing, setEditing] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState("");
  const [banner, setBanner] = useState("");
  const [setupError, setSetupError] = useState("");
  const [pending, setPending] = useState(false);
  /** The question whose 사용 switch is saving, so only its switch spins. */
  const [saving, setSaving] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "open" | { remove: FormField }>(null);
  // A period saved on a DRAFT event waits here while the operator confirms opening (#907 line).
  const [pendingPeriod, setPendingPeriod] = useState<Period | null>(null);
  // Unsaved completion notice text, so the preview follows the editor. Null until it is edited.
  const [noticeDraft, setNoticeDraft] = useState<string | null>(null);
  const notice = noticeDraft ?? form.data?.completionNotice ?? "";
  const context = eventContext(event);

  function remember(detail: FormDetail) {
    queryClient.setQueryData(queryKeys.form(eventId, detail.formId), detail);
    queryClient.setQueryData(queryKeys.forms(eventId, 0), {
      items: [
        {
          formId: detail.formId,
          acceptingApplications: detail.acceptingApplications,
          acceptingEdits: detail.acceptingEdits,
          opensAt: detail.opensAt,
          closesAt: detail.closesAt,
          registration: detail.registration,
        },
      ],
      page: forms.data?.page ?? { number: 0, size: 50, totalItems: 1, totalPages: 1 },
    });
  }

  async function afterFailure(caught: unknown, inEditor = false) {
    const copy = failureCopy(caught);
    if (inEditor) setFieldError(copy);
    else setBanner(copy);
    if (isApiError(caught, "INVALID_STATE_TRANSITION") || isApiError(caught, "CONCURRENT_MODIFICATION")) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
    }
    if (isApiError(caught, "VALIDATION_FAILED") && (caught.errors?.length ?? 0) === 0) {
      await reloadQuery(form);
    }
    if (isMissing(caught)) await reloadQuery(forms);
  }

  async function makeForm() {
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      remember(await createForm(eventId));
    } catch (caught) {
      if (isApiError(caught, "CONFLICT")) {
        await reloadQuery(forms);
        return;
      }
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  async function saveQuestion(draft: QuestionDraft, field: FormField | null) {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      const input = toInput(draft);
      remember(
        field
          ? await updateField(eventId, form.data.formId, field.fieldId, input)
          : await addField(eventId, form.data.formId, input),
      );
      setEditing(null);
    } catch (caught) {
      await afterFailure(caught, true);
    } finally {
      setPending(false);
    }
  }

  /** A question bundle (DEC-129): its questions the form lacks, added one by one as custom questions. */
  async function addBundle(bundle: QuestionBundle) {
    if (!form.data) return;
    const missing = missingQuestions(bundle, allFields);
    if (missing.length === 0) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      for (const input of missing) remember(await addField(eventId, form.data.formId, input));
    } catch (caught) {
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  async function saveSetup(setup: FormSetup) {
    if (!form.data) return;
    setBanner("");
    setSetupError("");
    setPending(true);
    try {
      remember(await putSetup(eventId, form.data.formId, setup));
    } catch (caught) {
      const saved = form.data.setup;
      const savedByTime = saved?.transport.partialByTime ?? false;
      const reason: LockReason =
        saved === null
          ? null
          : setup.attendance.mode !== (saved.attendance.mode ?? "SLOTS")
            ? "mode"
            : setup.transport.partialByTime !== savedByTime
              ? "byTime"
              : savedByTime &&
                  (setup.attendance.partial !== saved.attendance.partial ||
                    JSON.stringify(setup.schedule) !== JSON.stringify(saved.schedule))
                ? "byTimeOn"
                : null;
      setSetupError(setupFailureCopy(caught, reason));
      if (isMissing(caught)) await reloadQuery(forms);
    } finally {
      setPending(false);
    }
  }

  async function saveWording(field: FormField, changes: Partial<FieldInput>) {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      remember(await updateField(eventId, form.data.formId, field.fieldId, changes));
      setEditing(null);
    } catch (caught) {
      await afterFailure(caught, true);
    } finally {
      setPending(false);
    }
  }

  async function setHidden(field: FormField, hidden: boolean) {
    if (!form.data) return;
    setBanner("");
    setPending(true);
    setSaving(field.fieldId);
    try {
      remember(await updateField(eventId, form.data.formId, field.fieldId, { hidden }));
    } catch (caught) {
      await afterFailure(caught);
    } finally {
      setPending(false);
      setSaving(null);
    }
  }

  /**
   * The 또래 switch on the setup card. It shows the new state at once and does not put the page
   * into its loading state, so the rest of the screen stays still. A failure puts it back.
   */
  async function toggleCohort(field: FormField, on: boolean) {
    if (!form.data) return;
    const before = form.data;
    setBanner("");
    queryClient.setQueryData<FormDetail>(queryKeys.form(eventId, before.formId), {
      ...before,
      fields: before.fields.map((item) => (item.fieldId === field.fieldId ? { ...item, hidden: !on } : item)),
    });
    try {
      remember(await updateField(eventId, before.formId, field.fieldId, { hidden: !on }));
    } catch (caught) {
      queryClient.setQueryData(queryKeys.form(eventId, before.formId), before);
      await afterFailure(caught);
    }
  }

  /** Every question moves, base questions included. Turned-off generated questions keep their place. */
  async function move(field: FormField, step: -1 | 1) {
    if (!form.data) return;
    const neighbor = fields[fields.indexOf(field) + step];
    if (!neighbor) return;
    const ids = allFields.map((item) => item.fieldId);
    const from = ids.indexOf(field.fieldId);
    const to = ids.indexOf(neighbor.fieldId);
    ids.splice(from, 1);
    ids.splice(to, 0, field.fieldId);
    setBanner("");
    setPending(true);
    try {
      remember(await reorderFields(eventId, form.data.formId, ids));
    } catch (caught) {
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  async function removeQuestion(field: FormField) {
    if (!form.data) return;
    setDialog(null);
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      await deleteField(eventId, form.data.formId, field.fieldId);
      await reloadQuery(form);
    } catch (caught) {
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  /**
   * 신청 열기, or saving a period (DEC-095), which turns the switch on too. A DRAFT event opens
   * applications as it is (DEC-111 §2); starting the event is a separate step on its first day.
   */
  async function openApplications(period: Period | null = null): Promise<boolean> {
    if (!form.data) return false;
    setDialog(null);
    setPendingPeriod(null);
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      remember(
        period
          ? await setPeriod(eventId, form.data.formId, period.opensAt, period.closesAt)
          : await setAccepting(eventId, form.data.formId, true),
      );
      return true;
    } catch (caught) {
      await afterFailure(caught);
      return false;
    } finally {
      setPending(false);
    }
  }

  async function savePeriod(opensAt: string | null, closesAt: string | null): Promise<boolean> {
    if (opensAt === null && closesAt === null) return clearPeriod();
    if (event.lifecycleStatus === "DRAFT") {
      setPendingPeriod({ opensAt, closesAt });
      setDialog("open");
      return false;
    }
    return openApplications({ opensAt, closesAt });
  }

  /** Two empty times clear the period; the form stays as open or closed as it is now. */
  async function clearPeriod(): Promise<boolean> {
    if (!form.data) return false;
    setBanner("");
    setPending(true);
    try {
      remember(await setPeriod(eventId, form.data.formId, null, null));
      return true;
    } catch (caught) {
      await afterFailure(caught);
      return false;
    } finally {
      setPending(false);
    }
  }

  async function closeApplications() {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      remember(await setAccepting(eventId, form.data.formId, false));
    } catch (caught) {
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  const status = statusCopy(form.data ?? null, ended, pastEnd, timeZone);
  const bundles = bundlesFor(event.eventType);

  return (
    <OperatorShell
      title="신청서 설정"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={eventId ? `/events/${eventId}` : undefined}
      framed
      leading={
        <BackLink to={eventId ? `/events/${eventId}/participants` : "/events"} label="참가 운영" />
      }
      action={
        <EventSettingsLink eventId={eventId} />
      }
    >
      <div className="event-home">
        <div className="event-home__context">
          <div>
            {context ? <p className="event-home__facts">{context}</p> : null}
          </div>
          {status.badge ? <span className="event-home__badge">{status.badge}</span> : null}
        </div>
        {/* One block for the application state (#498): 신청 열기·닫기 and 신청 수정 받기 share it, divided by a line. */}
        <div className="registration-setup__status">
          <section className="event-home__welcome" aria-labelledby="registration-state-title">
            <span className="event-home__mark" aria-hidden="true">
              <img src={calendarCheck} alt="" />
            </span>
            <div className="event-home__welcome-copy">
              <h2 id="registration-state-title">{status.title}</h2>
              {status.lead ? <p>{sentenceLines(status.lead)}</p> : null}
            </div>
            {!form.data && canWrite ? (
              <Button type="button" variant="primary" size={40} loading={pending} onClick={() => void makeForm()}>
                신청서 만들기
              </Button>
            ) : null}
            {form.data && canWrite && !closedByEvent ? (
              form.data.registration !== "CLOSED" ? (
                <Button type="button" variant="secondary" size={40} loading={pending} onClick={() => void closeApplications()}>
                  {form.data.registration === "SCHEDULED" ? "예약 취소" : "신청 닫기"}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size={40}
                  loading={pending}
                  disabled={needsDates}
                  onClick={() => {
                    if (event.lifecycleStatus === "DRAFT") setDialog("open");
                    else void openApplications();
                  }}
                >
                  신청 열기
                </Button>
              )
            ) : null}
          </section>
          {needsDates && canWrite ? (
            <div className="registration-setup__dates">
              <EventDatesInline eventId={eventId} fallback={<p className="registration-setup__need-dates">행사 날짜를 먼저 정해 주세요.</p>} />
            </div>
          ) : null}
          {form.data && !closedByEvent && !needsDates ? (
            <RegistrationPeriod
              key={`${form.data.acceptingApplications}-${form.data.opensAt}-${form.data.closesAt}`}
              form={form.data}
              endDate={event.endDate}
              timeZone={timeZone}
              canWrite={canWrite}
              pending={pending}
              onSave={savePeriod}
            />
          ) : null}
          {form.data ? (
            <EditsSwitch eventId={eventId} form={form.data} canWrite={canWrite} status={event.lifecycleStatus} pastEnd={pastEnd} onSaved={remember} />
          ) : null}
        </div>
        {banner ? (
          <p className="registration-setup__alert" role="alert">
            {sentenceLines(banner)}
          </p>
        ) : null}
        {forms.isPending || (formId && form.isPending) ? <p>불러오는 중이에요.</p> : null}
        {forms.isError ? (
          <RetryButton onClick={() => reloadQuery(forms)}>
            다시 시도
          </RetryButton>
        ) : null}
        {form.data && canEdit ? (
          <SetupCard
            startDate={event.startDate}
            endDate={event.endDate}
            eventType={event.eventType}
            saved={form.data.setup}
            cohortOn={cohort ? !cohort.hidden : false}
            locked={locked}
            pending={pending}
            error={setupError}
            onSave={(setup) => void saveSetup(setup)}
            onCohort={(on) => {
              if (cohort) void toggleCohort(cohort, on);
            }}
          />
        ) : null}
        <div className="registration-setup__grid">
          <section
            className="registration-setup__panel registration-setup__panel--half"
            aria-labelledby="registration-fields-title"
          >
            <div className="registration-setup__heading">
              <h3 id="registration-fields-title">받을 정보</h3>
              {form.data ? <span>{fields.length}개</span> : null}
            </div>
            {form.data && locked ? <p className="registration-setup__note">{sentenceLines(LOCKED_COPY)}</p> : null}
            {form.data ? (
              <ul className="registration-setup__fields">
                {fields.map((field, index) =>
                  editing === field.fieldId ? (
                    <li key={field.fieldId}>
                      {field.kind === "SYSTEM" || field.presetKey ? (
                        <WordingEditor
                          field={field}
                          pending={pending}
                          serverError={fieldError}
                          onSave={(changes) => void saveWording(field, changes)}
                          onCancel={() => {
                            setEditing(null);
                            setFieldError("");
                          }}
                        />
                      ) : (
                        <QuestionEditor
                          initial={draftFromField(field)}
                          isNew={false}
                          locked={locked}
                          period={{ startDate: event.startDate, endDate: event.endDate }}
                          targets={fields.slice(0, index).filter(isConditionTarget)}
                          pending={pending}
                          serverError={fieldError}
                          onSave={(draft) => void saveQuestion(draft, field)}
                          onCancel={() => {
                            setEditing(null);
                            setFieldError("");
                          }}
                        />
                      )}
                    </li>
                  ) : (
                    <li key={field.fieldId} className="registration-setup__question">
                      <div className="registration-setup__summary">
                        <span className="registration-setup__label">{field.label}</span>
                        {field.kind === "SYSTEM" ? (
                          <span className="registration-setup__chip">기본 항목</span>
                        ) : (
                          <>
                            {field.presetKey ? <span className="registration-setup__chip">자동</span> : null}
                            <span className="registration-setup__chip">{TYPE_LABELS[field.answerType]}</span>
                            {field.required ? <span className="registration-setup__chip">필수</span> : null}
                          </>
                        )}
                        {field.hidden ? (
                          <span className="registration-setup__chip">{isToggle(field) ? "꺼짐" : "숨김"}</span>
                        ) : null}
                      </div>
                      {field.description ? (
                        <p className="registration-setup__condition">{field.description}</p>
                      ) : null}
                      {field.config.options ? (
                        <p className="registration-setup__condition">
                          보기: {optionSummary(field)}
                        </p>
                      ) : null}
                      {field.showWhen ? (
                        <p className="registration-setup__condition">{conditionSummary(field.showWhen, allFields)} 보여요</p>
                      ) : null}
                      {canEdit && editing === null ? (
                        <div className="registration-setup__actions">
                          {/* Every row has 위로·아래로·수정·사용 in the same places; one that cannot work here is disabled, not removed. */}
                          <IconButtonGroup label={`${field.label} 순서`}>
                            <IconButton
                              variant="tertiary"
                              label={`${field.label} 위로`}
                              icon={<ChevronUpIcon />}
                              disabled={pending || index === 0}
                              onClick={() => void move(field, -1)}
                            />
                            <IconButton
                              variant="tertiary"
                              label={`${field.label} 아래로`}
                              icon={<ChevronDownIcon />}
                              disabled={pending || index === fields.length - 1}
                              onClick={() => void move(field, 1)}
                            />
                          </IconButtonGroup>
                          <Button
                            type="button"
                            variant="secondary"
                            size={32}
                            aria-label={`${field.label} 수정`}
                            onClick={() => {
                              setFieldError("");
                              setEditing(field.fieldId);
                            }}
                          >
                            수정
                          </Button>
                          {/* 이름·전화 are always asked, and a question with no answers yet is deleted rather than hidden. */}
                          <Switch
                            size="s"
                            label="사용"
                            aria-label={`${field.label} 사용`}
                            checked={!field.hidden}
                            pending={saving === field.fieldId}
                            disabled={!canHide(field, locked) || (isToggle(field) && pending && saving !== field.fieldId)}
                            onChange={(on) => void setHidden(field, !on)}
                          />
                          {field.kind === "CUSTOM" && !field.presetKey && !locked ? (
                            <Button
                              type="button"
                              variant="danger-outline"
                              size={32}
                              aria-label={`${field.label} 삭제`}
                              onClick={() => setDialog({ remove: field })}
                            >
                              삭제
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  ),
                )}
              </ul>
            ) : null}
            {form.data && canEdit && editing === "new" ? (
              <QuestionEditor
                initial={emptyDraft({ startDate: event.startDate, endDate: event.endDate })}
                isNew
                locked={locked}
                period={{ startDate: event.startDate, endDate: event.endDate }}
                targets={fields.filter(isConditionTarget)}
                pending={pending}
                serverError={fieldError}
                onSave={(draft) => void saveQuestion(draft, null)}
                onCancel={() => {
                  setEditing(null);
                  setFieldError("");
                }}
              />
            ) : null}
            {form.data && canEdit && editing === null ? (
              <div className="registration-setup__manual">
                <Button
                  type="button"
                  variant="tertiary"
                  size={40}
                  onClick={() => {
                    setFieldError("");
                    setEditing("new");
                  }}
                >
                  직접 질문 추가
                </Button>
                <RowMenu
                  label="질문 묶음 추가"
                  disabled={pending}
                  trigger={{ className: "scene-button scene-button--tertiary scene-button--size-40", content: "질문 묶음 추가" }}
                  items={[...bundles.fitting, ...bundles.others].map((bundle, index) => ({
                    label: bundle.name,
                    disabled: missingQuestions(bundle, allFields).length === 0,
                    separated: bundles.fitting.length > 0 && index === bundles.fitting.length,
                    onSelect: () => void addBundle(bundle),
                  }))}
                />
              </div>
            ) : null}
          </section>
          {form.data ? <FormPreview fields={fields} completionNotice={notice} /> : null}
          {form.data ? (
            <CompletionNoticeEditor
              eventId={eventId}
              form={form.data}
              canWrite={canEdit}
              draft={notice}
              onDraft={setNoticeDraft}
              onSaved={remember}
            />
          ) : (
            <article className="registration-setup__inert">
              <h3>완료 안내</h3>
              <p>신청서를 만들면 쓸 수 있어요.</p>
            </article>
          )}
        </div>
      </div>
      {dialog === "open" ? (
        <ConfirmDialog
          title="신청을 열까요?"
          onClose={() => {
            setDialog(null);
            setPendingPeriod(null);
          }}
          dismiss="닫기"
          actions={
            <>
              <DialogAction variant="primary" onClick={() => void openApplications(pendingPeriod)}>
                신청 열기
              </DialogAction>
            </>
          }
        >
          <p>신청이 들어오면 행사 기간을 바꿀 수 없어요.</p>
        </ConfirmDialog>
      ) : null}
      {dialog !== null && dialog !== "open" ? (
        <ConfirmDialog
          title="질문을 삭제할까요?"
          onClose={() => setDialog(null)}
          dismiss="닫기"
          actions={
            <>
              <DialogAction variant="danger" onClick={() => void removeQuestion(dialog.remove)}>
                삭제
              </DialogAction>
            </>
          }
        >
          <p>&lsquo;{dialog.remove.label}&rsquo; 질문이 신청서에서 빠져요.</p>
        </ConfirmDialog>
      ) : null}
    </OperatorShell>
  );
}

type Period = { opensAt: string | null; closesAt: string | null };

/**
 * The application state in one place (#498). Before anything is received it is the design's
 * P10 A03-1 copy (설정 중, 참가 신청을 준비해 보세요., 공개 전). Once open it says 신청 받는 중, and
 * once closed after applications came in it says 신청 닫힘, so the screen never asks to prepare
 * a form that is already taking or took applications. Open or not is the server's `registration`
 * (DEC-095), so a reserved period reads "…에 열려요" and a passed closing time reads 신청 닫힘.
 */
function statusCopy(
  form: FormDetail | null,
  ended: boolean,
  pastEnd: boolean,
  timeZone: string,
): { title: string; lead?: string; badge?: string } {
  if (ended) return { title: "종료된 행사는 신청을 열 수 없어요." };
  if (pastEnd) return { title: "행사 종료일이 지나 신청을 받지 않아요." };
  if (!form) return { title: "참가 신청을 준비해 보세요.", lead: "신청서를 만들어 시작해 보세요.", badge: "설정 중" };
  if (form.registration === "OPEN") {
    return form.closesAt ? { title: "신청 받는 중", lead: `${formatPeriodTime(form.closesAt, timeZone)}에 닫혀요` } : { title: "신청 받는 중" };
  }
  if (form.registration === "SCHEDULED" && form.opensAt) {
    return { title: `${formatPeriodTime(form.opensAt, timeZone)}에 열려요`, badge: "공개 전" };
  }
  const closedByTime = form.acceptingApplications && form.closesAt !== null;
  if (closedByTime && form.closesAt) return { title: "신청 닫힘", lead: `${formatPeriodTime(form.closesAt, timeZone)}에 닫혔어요` };
  if (form.locked) return { title: "신청 닫힘" };
  return { title: "참가 신청을 준비해 보세요.", lead: "공개 전", badge: "설정 중" };
}

/** 또래 and generated questions are turned on and off; they are never deleted. */
/** Whether the row's 사용 switch works: generated questions and 또래 turn off, custom ones hide once applications arrive. */
function canHide(field: FormField, locked: boolean): boolean {
  return isToggle(field) || (field.kind === "CUSTOM" && !field.presetKey && locked);
}

function isToggle(field: FormField): boolean {
  return field.systemKey === "COHORT" || field.presetKey !== null;
}

function optionSummary(field: FormField): string {
  const labels = (field.config.options ?? []).filter((option) => !option.hidden).map((option) => option.label);
  return labels.length > 6 ? `${labels.slice(0, 6).join(", ")} 외 ${labels.length - 6}개` : labels.join(", ");
}

/** Which locked change a `409 FIELD_LOCKED` on the setup most likely refers to. */
type LockReason = "mode" | "byTime" | "byTimeOn" | null;

function setupFailureCopy(caught: unknown, reason: LockReason): string {
  if (isApiError(caught, "FORBIDDEN")) return "신청서를 바꿀 권한이 없어요.";
  if (isApiError(caught, "FIELD_LOCKED") && reason === "mode") {
    return "신청이 들어온 신청서라 부분 참석을 받는 방식을 바꿀 수 없어요. 방식을 원래대로 두고 저장해 주세요.";
  }
  if (isApiError(caught, "FIELD_LOCKED") && reason === "byTime") {
    return "신청이 들어온 신청서라 '도착·출발 시점에 맞는 차량만 보여 주기'를 바꿀 수 없어요. 원래대로 두고 저장해 주세요.";
  }
  if (isApiError(caught, "FIELD_LOCKED") && reason === "byTimeOn") {
    return "'도착·출발 시점에 맞는 차량만 보여 주기'가 켜진 채 신청이 들어와서, 부분 참석 받기와 첫·마지막·집회 칸은 바꿀 수 없어요. 원래대로 두고 저장해 주세요.";
  }
  if (isApiError(caught, "FIELD_LOCKED")) {
    return "신청이 들어온 뒤에는 이미 받은 질문의 표시 조건이 바뀌는 설정은 저장할 수 없어요. 참석 방식 질문을 통째로 없애거나 새로 만드는 변경이 여기에 해당해요.";
  }
  if (isApiError(caught, "CONFLICT")) {
    return "직접 만든 질문이 이 설정으로 사라지는 질문이나 보기에 조건을 걸고 있어요. 그 조건을 먼저 바꿔 주세요.";
  }
  if (isApiError(caught, "VALIDATION_FAILED")) {
    const field = caught.errors?.[0]?.field;
    if (field === "eventPeriod" || field === "schedule") {
      return "행사 날짜가 바뀌었어요. 화면을 새로 고친 뒤 다시 저장해 주세요.";
    }
    if (field === "fields") return "질문은 100개까지 만들 수 있어요.";
  }
  return "설정을 저장하지 못했어요. 다시 시도해 주세요.";
}

function failureCopy(caught: unknown): string {
  if (isApiError(caught, "FORBIDDEN", "OVERRIDE_REQUIRED")) return "신청서를 바꿀 권한이 없어요.";
  if (isApiError(caught, "VALIDATION_FAILED")) {
    const field = caught.errors?.[0]?.field;
    if (field === "label" || field === "customLabel") return LENGTH_COPY;
    if (field === "showWhen" || field === "fieldIds") return CONDITION_COPY;
    if (field === "description") return "설명은 500자까지 쓸 수 있어요.";
    if (field === "fields") return "질문은 100개까지 만들 수 있어요.";
    if (field === "closesAt") return "닫는 시각은 지금과 여는 시각보다 뒤여야 해요.";
    if (field === "opensAt") return "여는 시각을 다시 확인해 주세요.";
    if (field === "config") return "답변 설정을 확인해 주세요. 보기는 1–50개, 보기 문구는 1–100자, 안내 문구는 100자까지예요.";
  }
  if (isApiError(caught, "FIELD_LOCKED")) return LOCKED_COPY;
  if (conflictReason(caught) === "EVENT_PERIOD_REQUIRED") return "행사 날짜를 먼저 정해 주세요.";
  if (isApiError(caught, "CONFLICT")) {
    return "지금은 이렇게 바꿀 수 없어요. 다른 질문의 표시 조건에 쓰이는 질문이거나, 신청서 설정을 따르는 질문이에요.";
  }
  if (isApiError(caught, "INVALID_STATE_TRANSITION")) return "끝난 행사에서는 신청을 열 수 없어요.";
  if (isApiError(caught, "CONCURRENT_MODIFICATION")) return "다른 변경이 먼저 반영됐어요. 다시 확인해 주세요.";
  if (isMissing(caught)) return "신청서를 찾을 수 없어요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}

function isMissing(caught: unknown): boolean {
  return isApiError(caught) && (caught.code === "RESOURCE_NOT_FOUND" || caught.status === 404);
}
