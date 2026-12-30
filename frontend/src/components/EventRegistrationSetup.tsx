import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { BackLink } from "./BackLink";
import calendarCheck from "../assets/event-home/calendar-check.svg";
import { eventDays } from "./eventDays";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import type { FieldInput, FormDetail, FormField, FormSetup } from "../api/forms";
import {
  addField,
  createForm,
  deleteField,
  getForm,
  listForms,
  pinnedConsents,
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
import { AddressButton } from "./ParticipantAddress";
import { Button } from "./Button";
import { EditsSwitch } from "./EditsSwitch";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { EventSettingsLink } from "./EventSettingsLink";
import { OperatorShell } from "./OperatorShell";
import { CapacitySetting } from "./CapacitySetting";
import { RegistrationPeriod } from "./RegistrationPeriod";
import { formatPeriodTime, pastEndDate } from "./registrationPeriod";
import { eventTimeZone } from "./eventTimeZone";
import { Switch } from "./Switch";
import { RowMenu } from "./RowMenu";
import { FormNoticeEditor, type FormNoticeKind } from "./formBuilder/FormNoticeEditor";
import { FormPreview } from "./formBuilder/FormPreview";
import { QuestionEditor } from "./formBuilder/QuestionEditor";
import { SetupCard } from "./formBuilder/SetupCard";
import { applyBundle, applySetup, asksConsent, startQuestions } from "./formBuilder/startForm";
import { ExampleDialog } from "./formBuilder/ExampleDialog";
import { applyExample, type FormExample } from "./formBuilder/formExamples";
import { WordingEditor } from "./formBuilder/WordingEditor";
import { enabledFeatures } from "../api/eventFeatures";
import {
  bundleDone,
  bundlesFor,
  guardianConsentMissing,
  guardianFix,
  type QuestionBundle,
} from "./formBuilder/questionBundles";
import {
  typeLabel,
  conditionSummary,
  draftFromField,
  emptyDraft,
  isConditionTarget,
  toInput,
  type QuestionDraft,
} from "./formBuilder/questionDraft";
import { branches, followUpAnchor, type FollowUpSpot } from "./formBuilder/followUps";
import { applyMove, type FlowMove, type FlowSpot } from "./formBuilder/formFlow";
import { FormFlow } from "./formBuilder/FormFlow";
import { SegmentedControl } from "./SegmentedControl";
import { eventContext } from "./eventFormat";
import "./EventHome.css";
import "./EventRegistrationSetup.css";
import "./formBuilder/QuestionEditor.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { plain, type Say } from "../api/eventWords";
import { useSay } from "./eventWordsContext";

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
  const t = useSay();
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
  // 정원 (DEC-158) decides who is in, so it follows the people permissions, not the form's.
  const canReadPeople = permissions.data?.effective.includes("PARTICIPANT_READ") ?? false;
  const ended = event.lifecycleStatus === "ENDED" || event.lifecycleStatus === "ARCHIVED";
  // The server refuses question and setup edits once the event is ended or archived (#802).
  const canEdit = canWrite && !ended;
  const canWritePeople = (permissions.data?.effective.includes("PARTICIPANT_WRITE") ?? false) && !ended;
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
  // 동의 questions stay at the end, so nothing moves them or past them (DEC-148).
  const pinned = new Set(pinnedConsents(allFields).map((field) => field.fieldId));
  const locked = form.data?.locked ?? false;
  /** A question's id, "new", or a new question: under an option of another one, or at a place on the 순서도. */
  const [editing, setEditing] = useState<string | FollowUpSpot | FlowSpot | null>(null);
  const [view, setView] = useState<"list" | "flow">("list");
  const [fieldError, setFieldError] = useState("");
  const [banner, setBanner] = useState("");
  const [setupError, setSetupError] = useState("");
  const [pending, setPending] = useState(false);
  /** 신청서 예시: open, or asking before the picked one replaces the form's questions. */
  const [examples, setExamples] = useState<null | "pick" | FormExample>(null);
  const [exampleError, setExampleError] = useState("");
  /** The question whose 사용 switch is saving, so only its switch spins. */
  const [saving, setSaving] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "open" | { remove: FormField }>(null);
  /** 신청 열기 waiting while the operator answers that the 보호자 동의 is missing (#1397). */
  const [guardianNext, setGuardianNext] = useState<null | (() => void)>(null);
  // A period saved on a DRAFT event waits here while the operator confirms opening (#907 line).
  const [pendingPeriod, setPendingPeriod] = useState<Period | null>(null);
  // Unsaved notice texts, so the preview follows the editor. Null until edited.
  const [startDraft, setStartDraft] = useState<string | null>(null);
  const [completionDraft, setCompletionDraft] = useState<string | null>(null);
  const startNotice = startDraft ?? form.data?.startNotice ?? "";
  const completionNotice = completionDraft ?? form.data?.completionNotice ?? "";
  /** Presses of 시작 안내·완료 안내; each one brings the editor into view, also when it is open already. */
  const [noticeOpened, setNoticeOpened] = useState(0);
  const context = eventContext(event);
  /** The right panel (#1253): a question's editor (`editing`), the setup, a notice, or else the preview. */
  const [panel, setPanel] = useState<null | "setup" | FormNoticeKind>(null);
  const sideRef = useRef<HTMLElement>(null);
  const narrow = useNarrow();
  /** The 순서도 needs the width; a narrow window has the list only (DEC-173). */
  const flowing = view === "flow" && !narrow;
  const followUp = typeof editing === "object" && editing !== null && "optionId" in editing ? editing : null;
  const flowSpot = typeof editing === "object" && editing !== null && "before" in editing ? editing : null;
  const editingField = typeof editing === "string" && editing !== "new" ? (fields.find((field) => field.fieldId === editing) ?? null) : null;
  const followUpAnswer = followUp
    ? allFields.find((field) => field.fieldId === followUp.parentId)?.config.options?.find((option) => option.optionId === followUp.optionId)?.label
    : undefined;
  const placed = branches(fields);
  const sideOpen = editingField !== null || followUp !== null || flowSpot !== null || editing === "new" || panel !== null;
  const sideLabel = editingField
    ? editingField.label
    : followUp
      ? `${followUpAnswer ?? ""} › 새 질문`
    : flowSpot?.title
      ? `${flowSpot.title} › 새 질문`
    : editing === "new" || flowSpot
      ? "새 질문"
      : panel === "setup"
        ? "신청서 설정"
        : panel === "start"
          ? "시작 안내"
          : panel === "completion"
            ? "완료 안내"
            : "참가자 화면 미리보기";

  // A form not set up yet opens on its setup (#1253): that is the first thing to do with it.
  const unsetFormId = form.data && form.data.setup === null && canEdit ? form.data.formId : null;
  const [openedSetupFor, setOpenedSetupFor] = useState<string | null>(null);
  if (unsetFormId && openedSetupFor !== unsetFormId) {
    setOpenedSetupFor(unsetFormId);
    setEditing(null);
    setPanel("setup");
  }

  function openPanel(next: "setup" | FormNoticeKind) {
    if (next !== "setup") setNoticeOpened((count) => count + 1);
    setEditing(null);
    setFieldError("");
    setPanel(next);
  }

  function closePanel() {
    setEditing(null);
    setFieldError("");
    setPanel(null);
  }

  const noticeButtons = (
    <span className="registration-setup__notices">
      <Button type="button" variant="tertiary" size={32} onClick={() => openPanel("start")}>
        시작 안내
      </Button>
      <Button type="button" variant="tertiary" size={32} onClick={() => openPanel("completion")}>
        완료 안내
      </Button>
    </span>
  );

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

  /** 신청서 만들기: pick an example first. Without dates there is nothing to make questions for yet. */
  function makeForm() {
    setBanner("");
    setFieldError("");
    if (eventDays(event).length > 0) setExamples("pick");
    else void saveExample(null);
  }

  /**
   * The picked example becomes the form (#1385): a new one, or in place of the questions a form without
   * applications has. Every example asks the 개인정보 동의 (DEC-146).
   */
  async function saveExample(example: FormExample | null) {
    setExampleError("");
    setPending(true);
    let made: FormDetail | null = form.data ?? null;
    try {
      made ??= await createForm(eventId);
      if (example) {
        await applyExample(eventId, made, example, event, (detail) => {
          made = detail;
        });
      }
      remember(made);
      setExamples(null);
      closePanel();
    } catch (caught) {
      if (made) remember(made);
      if (isApiError(caught, "CONFLICT") && !made) {
        setExamples(null);
        await reloadQuery(forms);
        return;
      }
      if (example) setExampleError(failureCopy(caught));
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

  /** 이어질 질문 추가: the question itself is saved first when it changed, since a follow-up needs the option's id. */
  async function startFollowUp(draft: QuestionDraft, field: FormField | null, index: number, changed: boolean) {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    let parent = field ?? undefined;
    if (changed || !parent) {
      const known = new Set(form.data.fields.map((item) => item.fieldId));
      setPending(true);
      try {
        const saved = field
          ? await updateField(eventId, form.data.formId, field.fieldId, toInput(draft))
          : await addField(eventId, form.data.formId, toInput(draft));
        remember(saved);
        parent = saved.fields.find((item) => (field ? item.fieldId === field.fieldId : !known.has(item.fieldId)));
      } catch (caught) {
        await afterFailure(caught, true);
        return;
      } finally {
        setPending(false);
      }
    }
    const option = parent?.config.options?.[index];
    if (parent && option) setEditing({ parentId: parent.fieldId, optionId: option.optionId });
  }

  /** Adds the follow-up, puts it under its option, and goes back to the question for the next one. */
  async function saveFollowUp(draft: QuestionDraft, spot: FollowUpSpot) {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      const anchor = followUpAnchor(spot, fields);
      const ids = allFields.map((field) => field.fieldId);
      const added = await addField(eventId, form.data.formId, toInput(draft));
      remember(added);
      setEditing(spot.parentId);
      const made = added.fields.find((field) => !ids.includes(field.fieldId));
      if (made) {
        ids.splice(ids.indexOf(anchor) + 1, 0, made.fieldId);
        remember(await reorderFields(eventId, added.formId, ids));
      }
    } catch (caught) {
      await afterFailure(caught, true);
    } finally {
      setPending(false);
    }
  }

  /** ⊕ on the 순서도 (DEC-173): adds the question and puts it at the place it was written for. */
  async function saveAtSpot(draft: QuestionDraft, spot: FlowSpot) {
    if (!form.data) return;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      const ids = allFields.map((field) => field.fieldId);
      const added = await addField(eventId, form.data.formId, toInput(draft));
      remember(added);
      setEditing(null);
      const made = added.fields.find((field) => !ids.includes(field.fieldId));
      if (made && spot.before !== null) {
        ids.splice(ids.indexOf(spot.before), 0, made.fieldId);
        remember(await reorderFields(eventId, added.formId, ids));
      }
    } catch (caught) {
      await afterFailure(caught, true);
    } finally {
      setPending(false);
    }
  }

  /**
   * A question dragged on the 순서도 (DEC-173): the order, and the condition when it went to another answer.
   * The chart shows the result at once. If a step fails it goes back to what the server has.
   */
  async function moveOnFlow(change: FlowMove) {
    if (!form.data) return;
    let saved = form.data;
    const { formId } = saved;
    const order = async () => {
      saved = await reorderFields(eventId, formId, change.ids);
    };
    const condition = async () => {
      if (change.showWhen !== undefined) saved = await updateField(eventId, formId, change.fieldId, { showWhen: change.showWhen });
    };
    setBanner("");
    setPending(true);
    queryClient.setQueryData<FormDetail>(queryKeys.form(eventId, formId), { ...saved, fields: applyMove(change, allFields) });
    try {
      for (const step of change.conditionFirst ? [condition, order] : [order, condition]) await step();
      remember(saved);
    } catch (caught) {
      remember(saved);
      await afterFailure(caught);
    } finally {
      setPending(false);
    }
  }

  /** A question bundle (DEC-129): its questions the form lacks, added one by one as custom questions. */
  async function addBundle(bundle: QuestionBundle): Promise<boolean> {
    if (!form.data) return false;
    if (bundleDone(bundle, allFields)) return true;
    setBanner("");
    setFieldError("");
    setPending(true);
    try {
      await applyBundle(eventId, form.data, bundle, remember);
      return true;
    } catch (caught) {
      await afterFailure(caught);
      return false;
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
      if (form.data.setup === null) await startQuestions(eventId, form.data.formId, event.eventType, setup, remember);
      else await applySetup(eventId, form.data.formId, setup, remember);
      // The made questions show in the list and the preview at once (#1253).
      setPanel(null);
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
      setSetupError(setupFailureCopy(caught, reason, t));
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

  /** One step up or down the list (#1330): any question, past any other. Turned-off generated questions keep their place. */
  async function move(field: FormField, neighbor: FormField | undefined) {
    if (!form.data) return;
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

  /**
   * A form whose questions were never made has no 개인정보 동의 (DEC-146), so opening leads to the
   * setup first. One the operator wrote by hand, consent included, or one that took applications
   * already opens as it is.
   */
  function questionsFirst(): boolean {
    if (!form.data || form.data.setup !== null || form.data.locked || asksConsent(form.data.fields)) return false;
    setBanner("질문을 먼저 만들어 주세요.");
    openPanel("setup");
    return true;
  }

  /**
   * Children may apply but no 보호자 agrees for them (#1397, 개인정보 보호법 제22조의2): asks first, then
   * `next` goes on with opening when the operator opens as it is.
   */
  function guardianFirst(next: () => void): boolean {
    if (!form.data || !guardianConsentMissing(event.eventType, form.data.fields, form.data.locked)) return false;
    setGuardianNext(() => next);
    return true;
  }

  async function addGuardianConsent() {
    if (!form.data) return;
    const fix = guardianFix(form.data.fields);
    const next = guardianNext;
    setGuardianNext(null);
    // The operator was opening applications: once the consent is in, the opening goes on (#1440).
    if ((await addBundle(fix)) && next) next();
  }

  async function savePeriod(opensAt: string | null, closesAt: string | null): Promise<boolean> {
    if (opensAt === null && closesAt === null) return clearPeriod();
    if (questionsFirst()) return false;
    if (guardianFirst(() => void openPeriod({ opensAt, closesAt }))) return false;
    return openPeriod({ opensAt, closesAt });
  }

  async function openPeriod({ opensAt, closesAt }: Period): Promise<boolean> {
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

  /** Another example may replace the questions until someone applies. */
  const offersExamples = canEdit && !locked && !needsDates && eventDays(event).length > 0;
  const applyButton =
    !form.data || !canWrite || closedByEvent ? null : form.data.registration !== "CLOSED" ? (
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
          if (questionsFirst()) return;
          const open = () => {
            if (event.lifecycleStatus === "DRAFT") setDialog("open");
            else void openApplications();
          };
          if (!guardianFirst(open)) open();
        }}
      >
        신청 열기
      </Button>
    );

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
              <Button type="button" variant="primary" size={40} loading={pending} onClick={makeForm}>
                신청서 만들기
              </Button>
            ) : null}
            {applyButton && (offersExamples || form.data?.registration === "OPEN") ? (
              <div className="event-home__welcome-actions">
                {/* Once open, the address is what to do next: send it (#1440). */}
                {form.data?.registration === "OPEN" ? <AddressButton eventId={eventId} variant="primary" /> : null}
                {applyButton}
                {/* Beside 신청 열기, where someone who has not opened applications yet looks first. */}
                {offersExamples ? (
                  <Button type="button" variant="secondary" size={40} disabled={pending} onClick={() => setExamples("pick")}>
                    신청서 예시 가져오기
                  </Button>
                ) : null}
              </div>
            ) : (
              applyButton
            )}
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
          {form.data && canReadPeople ? <CapacitySetting eventId={eventId} canWrite={canWritePeople} /> : null}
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
        {form.data && locked ? <p className="registration-setup__note">{sentenceLines(LOCKED_COPY)}</p> : null}
        {form.data ? (
          <div className={`registration-setup__workspace${flowing && !sideOpen ? " registration-setup__workspace--wide" : ""}`}>
            <section className="registration-setup__list" aria-labelledby="registration-fields-title">
              <div className="registration-setup__group-head">
                <h3 className="registration-setup__group-title">
                  <span id="registration-fields-title">질문</span> <span className="registration-setup__group-count">{fields.length}</span>
                </h3>
                {narrow ? null : (
                  <SegmentedControl
                    label="질문 보기 방식"
                    value={view}
                    options={[
                      { value: "list", label: "목록" },
                      { value: "flow", label: "순서도" },
                    ]}
                    onChange={setView}
                  />
                )}
                {canEdit ? (
                  <button
                    type="button"
                    className="registration-setup__group-setup scene-press scene-press--text"
                    aria-label="신청서 설정"
                    onClick={() => openPanel("setup")}
                  >
                    설정
                  </button>
                ) : null}
              </div>
              {flowing ? (
                <FormFlow
                  fields={fields}
                  all={allFields}
                  canEdit={canEdit}
                  locked={locked}
                  pending={pending}
                  editing={editingField?.fieldId ?? null}
                  adding={flowSpot}
                  stateOf={(field) => (field.hidden ? (isToggle(field) ? "꺼짐" : "숨김") : null)}
                  onOpen={(field) => {
                    setFieldError("");
                    setPanel(null);
                    setEditing(field.fieldId);
                  }}
                  onAdd={(spot) => {
                    setFieldError("");
                    setPanel(null);
                    setEditing(spot);
                  }}
                  onMove={(change) => void moveOnFlow(change)}
                />
              ) : (
                <ul className="registration-setup__fields">
                  {fields.map((field, index) => {
                    const branch = placed.get(field.fieldId);
                    const answer = branch ? (
                      <span className="registration-setup__answer" title={`${conditionSummary(field.showWhen, allFields)} 보여요`}>
                        {branch.answer}
                      </span>
                    ) : null;
                    return (
                    <li
                      key={field.fieldId}
                      className={[
                        "registration-setup__question",
                        editing === field.fieldId ? "registration-setup__question--editing" : "",
                        field.hidden ? "registration-setup__question--off" : "",
                        branch ? "registration-setup__question--follow" : "",
                        branch && branch.depth > 1 ? "registration-setup__question--deep" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {canEdit ? (
                        <button
                          type="button"
                          className="registration-setup__open"
                          aria-label={`${field.label} 수정`}
                          aria-current={editing === field.fieldId ? "true" : undefined}
                          onClick={() => {
                            setFieldError("");
                            setPanel(null);
                            setEditing(field.fieldId);
                          }}
                        >
                          {answer}
                          <span className="registration-setup__label">{field.label}</span>
                          {field.hidden ? <span className="registration-setup__chip registration-setup__chip--state">{isToggle(field) ? "꺼짐" : "숨김"}</span> : null}
                        </button>
                      ) : (
                        <span className="registration-setup__open">
                          {answer}
                          <span className="registration-setup__label">{field.label}</span>
                          {field.hidden ? <span className="registration-setup__chip registration-setup__chip--state">{isToggle(field) ? "꺼짐" : "숨김"}</span> : null}
                        </span>
                      )}
                      {/* Fixed columns (필수 · 종류 · 조건) so the marks line up from row to row; an empty cell keeps its place. */}
                      <span className="registration-setup__chips">
                        <span className="registration-setup__cell">
                          {field.required ? <span className="registration-setup__chip registration-setup__chip--required">필수</span> : null}
                        </span>
                        <span className="registration-setup__cell registration-setup__cell--type">
                          {field.kind === "SYSTEM" ? null : <span className="registration-setup__chip">{typeLabel(field)}</span>}
                        </span>
                        <span className="registration-setup__cell">
                          {field.showWhen && !branch ? (
                            <span className="registration-setup__chip" title={`${conditionSummary(field.showWhen, allFields)} 보여요`}>
                              조건
                            </span>
                          ) : null}
                        </span>
                      </span>
                      {canEdit ? (
                        <span className="registration-setup__row-tools">
                          <IconButtonGroup label={`${field.label} 순서`}>
                            <IconButton
                              variant="tertiary"
                              size={32}
                              label={`${field.label} 위로`}
                              icon={<ChevronUpIcon />}
                              disabled={pending || index === 0 || pinned.has(field.fieldId)}
                              onClick={() => void move(field, fields[index - 1])}
                            />
                            <IconButton
                              variant="tertiary"
                              size={32}
                              label={`${field.label} 아래로`}
                              icon={<ChevronDownIcon />}
                              disabled={pending || index === fields.length - 1 || pinned.has(field.fieldId) || pinned.has(fields[index + 1]!.fieldId)}
                              onClick={() => void move(field, fields[index + 1])}
                            />
                          </IconButtonGroup>
                          {/* 이름·전화 are always asked, and a question with no answers yet is deleted rather than hidden. */}
                          <Switch
                            size="s"
                            aria-label={`${field.label} 사용`}
                            checked={!field.hidden}
                            pending={saving === field.fieldId}
                            disabled={!canHide(field, locked) || (isToggle(field) && pending && saving !== field.fieldId)}
                            onChange={(on) => void setHidden(field, !on)}
                          />
                        </span>
                      ) : null}
                    </li>
                    );
                  })}
                </ul>
              )}
              {canEdit ? (
                <div className="registration-setup__manual">
                  {flowing ? null : (
                    <Button
                      type="button"
                      variant="secondary"
                      size={32}
                      onClick={() => {
                        setFieldError("");
                        setPanel(null);
                        setEditing("new");
                      }}
                    >
                      직접 질문 추가
                    </Button>
                  )}
                  <RowMenu
                    label="질문 묶음 추가"
                    disabled={pending}
                    trigger={{ className: "scene-button scene-button--secondary scene-button--size-32", content: "질문 묶음 추가" }}
                    items={[...bundles.fitting, ...bundles.others].map((bundle, index) => ({
                      label: bundle.name,
                      details: bundle.questions.map((input) => input.label ?? ""),
                      disabled: bundleDone(bundle, allFields),
                      separated: bundles.fitting.length > 0 && index === bundles.fitting.length,
                      onSelect: () => void addBundle(bundle),
                    }))}
                  />
                  <span className="registration-setup__spacer" />
                  {noticeButtons}
                </div>
              ) : (
                <div className="registration-setup__manual">
                  <span className="registration-setup__spacer" />
                  {noticeButtons}
                </div>
              )}
            </section>
            {flowing && !sideOpen ? null : (
              <aside
                className={[
                  "registration-setup__side",
                  sideOpen ? "registration-setup__side--open" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={sideLabel}
                ref={sideRef}
              >
                {sideOpen ? (
                  <div className="registration-setup__side-head">
                    <h3>{sideLabel}</h3>
                    <Button type="button" variant="tertiary" size={32} onClick={closePanel}>
                      {narrow || flowing ? "닫기" : "미리보기"}
                    </Button>
                  </div>
                ) : null}
                {editingField ? (
                  <>
                    {editingField.kind === "SYSTEM" || editingField.presetKey ? (
                      <WordingEditor
                        key={editingField.fieldId}
                        field={editingField}
                        pending={pending}
                        serverError={fieldError}
                        onSave={(changes) => void saveWording(editingField, changes)}
                        onCancel={closePanel}
                      />
                    ) : (
                      <QuestionEditor
                        key={editingField.fieldId}
                        initial={draftFromField(editingField)}
                        isNew={false}
                        locked={locked}
                        period={{ startDate: event.startDate, endDate: event.endDate }}
                        targets={fields.slice(0, fields.indexOf(editingField)).filter(isConditionTarget)}
                        pending={pending}
                        serverError={fieldError}
                        fields={fields}
                        fieldId={editingField.fieldId}
                        onSave={(draft) => void saveQuestion(draft, editingField)}
                        onFollowUp={(draft, option, changed) => void startFollowUp(draft, editingField, option, changed)}
                        onCancel={closePanel}
                      />
                    )}
                    {editingField.showWhen ? (
                      <p className="registration-setup__condition">{conditionSummary(editingField.showWhen, allFields)} 보여요</p>
                    ) : null}
                    {editingField.kind === "CUSTOM" && !editingField.presetKey && !locked ? (
                      <div className="registration-setup__side-foot">
                        <Button
                          type="button"
                          variant="danger-outline"
                          size={32}
                          aria-label={`${editingField.label} 삭제`}
                          onClick={() => setDialog({ remove: editingField })}
                        >
                          삭제
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : followUp ? (
                  <QuestionEditor
                    key={`${followUp.parentId}-${followUp.optionId}`}
                    initial={{
                      ...emptyDraft({ startDate: event.startDate, endDate: event.endDate }),
                      showWhen: { fieldId: followUp.parentId, optionIds: [followUp.optionId] },
                    }}
                    isNew
                    locked={locked}
                    period={{ startDate: event.startDate, endDate: event.endDate }}
                    targets={fields.slice(0, fields.findIndex((field) => field.fieldId === followUpAnchor(followUp, fields)) + 1).filter(isConditionTarget)}
                    pending={pending}
                    serverError={fieldError}
                    onSave={(draft) => void saveFollowUp(draft, followUp)}
                    onCancel={() => {
                      setFieldError("");
                      setEditing(followUp.parentId);
                    }}
                  />
                ) : flowSpot ? (
                  <QuestionEditor
                    key={`${flowSpot.title}-${flowSpot.before}`}
                    initial={{ ...emptyDraft({ startDate: event.startDate, endDate: event.endDate }), showWhen: flowSpot.when }}
                    isNew
                    locked={locked}
                    period={{ startDate: event.startDate, endDate: event.endDate }}
                    targets={(flowSpot.before === null ? fields : fields.slice(0, fields.findIndex((field) => field.fieldId === flowSpot.before))).filter(isConditionTarget)}
                    pending={pending}
                    serverError={fieldError}
                    onSave={(draft) => void saveAtSpot(draft, flowSpot)}
                    onCancel={closePanel}
                  />
                ) : editing === "new" ? (
                  <QuestionEditor
                    key="new"
                    initial={emptyDraft({ startDate: event.startDate, endDate: event.endDate })}
                    isNew
                    locked={locked}
                    period={{ startDate: event.startDate, endDate: event.endDate }}
                    targets={fields.filter(isConditionTarget)}
                    pending={pending}
                    serverError={fieldError}
                    onSave={(draft) => void saveQuestion(draft, null)}
                    onFollowUp={(draft, option, changed) => void startFollowUp(draft, null, option, changed)}
                    onCancel={closePanel}
                  />
                ) : panel === "setup" && canEdit ? (
                  <SetupCard
                    startDate={event.startDate}
                    endDate={event.endDate}
                    dates={event.dates}
                    eventType={event.eventType}
                    features={enabledFeatures(event)}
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
                ) : (
                  <>
                    {panel === "start" ? (
                      <FormNoticeEditor
                        kind="start"
                        opened={noticeOpened}
                        eventId={eventId}
                        form={form.data}
                        canWrite={canEdit}
                        draft={startNotice}
                        onDraft={setStartDraft}
                        onSaved={remember}
                      />
                    ) : null}
                    <FormPreview
                      fields={fields}
                      startNotice={startNotice}
                      completionNotice={completionNotice}
                      retentionMonths={event.privacyRetentionMonths}
                    />
                    {panel === "completion" ? (
                      <FormNoticeEditor
                        kind="completion"
                        opened={noticeOpened}
                        eventId={eventId}
                        form={form.data}
                        canWrite={canEdit}
                        draft={completionNotice}
                        onDraft={setCompletionDraft}
                        onSaved={remember}
                      />
                    ) : null}
                  </>
                )}
              </aside>
            )}
          </div>
        ) : null}
      </div>
      {examples ? (
        <ExampleDialog
          event={event}
          pending={pending}
          error={examples === "pick" ? exampleError : ""}
          onClose={() => setExamples(null)}
          onUse={(example) => {
            if (form.data) setExamples(example);
            else void saveExample(example);
          }}
        />
      ) : null}
      {/* Over the examples, so 닫기 goes back to what was picked or read there. */}
      {examples && examples !== "pick" ? (
        <ConfirmDialog
          title="이 신청서로 바꿀까요?"
          onClose={() => setExamples("pick")}
          dismiss="닫기"
          dismissDisabled={pending}
          actions={
            <DialogAction variant="primary" loading={pending} onClick={() => void saveExample(examples)}>
              바꾸기
            </DialogAction>
          }
        >
          <p>지금 있는 질문은 지우고 &lsquo;{examples.name}&rsquo; 질문으로 바꿔요.</p>
          {exampleError ? <p role="alert">{exampleError}</p> : null}
        </ConfirmDialog>
      ) : null}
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
      {guardianNext ? (
        <ConfirmDialog
          title="보호자 동의가 없어요"
          onClose={() => setGuardianNext(null)}
          dismiss="닫기"
          actions={
            <>
              <DialogAction
                variant="secondary"
                onClick={() => {
                  const next = guardianNext;
                  setGuardianNext(null);
                  next();
                }}
              >
                그대로 열기
              </DialogAction>
              <DialogAction variant="primary" onClick={() => void addGuardianConsent()}>
                보호자 동의 넣기
              </DialogAction>
            </>
          }
        >
          <p>만 14세 미만은 보호자 동의를 받아야 해요.</p>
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

const NARROW_QUERY = "(max-width: 1023px)";

/** Below 1024px the panel covers the screen and its button closes it; beside the list it brings the preview back. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(NARROW_QUERY);
    const change = () => setNarrow(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return narrow;
}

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
  if (ended) return { title: "종료한 행사는 신청을 열 수 없어요." };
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

/** Which locked change a `409 FIELD_LOCKED` on the setup most likely refers to. */
type LockReason = "mode" | "byTime" | "byTimeOn" | null;

function setupFailureCopy(caught: unknown, reason: LockReason, t: Say = plain): string {
  if (isApiError(caught, "FORBIDDEN")) return "신청서를 바꿀 권한이 없어요.";
  if (isApiError(caught, "FIELD_LOCKED") && reason === "mode") {
    return "신청이 들어온 신청서라 부분 참석을 받는 방식을 바꿀 수 없어요. 방식을 원래대로 두고 저장해 주세요.";
  }
  if (isApiError(caught, "FIELD_LOCKED") && reason === "byTime") {
    return "신청이 들어온 신청서라 '도착·출발 시점에 맞는 차량만 보여 주기'를 바꿀 수 없어요. 원래대로 두고 저장해 주세요.";
  }
  if (isApiError(caught, "FIELD_LOCKED") && reason === "byTimeOn") {
    return t`'도착·출발 시점에 맞는 차량만 보여 주기'가 켜진 채 신청이 들어와서, 부분 참석 받기와 첫·마지막·집회 칸은 바꿀 수 없어요. 원래대로 두고 저장해 주세요.`;
  }
  if (isApiError(caught, "FIELD_LOCKED")) {
    return "신청을 받은 뒤에는 조건을 바꿀 수 없어요.";
  }
  if (isApiError(caught, "CONFLICT")) {
    return "이 설정으로 사라질 질문이나 보기를, 직접 만든 질문이 표시 조건으로 쓰고 있어요. 그 조건을 먼저 바꿔 주세요.";
  }
  if (isApiError(caught, "VALIDATION_FAILED")) {
    const field = caught.errors?.[0]?.field;
    if (field === "eventPeriod" || field === "schedule") {
      return "행사 날짜가 바뀌었어요. 화면을 새로 고친 뒤 다시 저장해 주세요.";
    }
    if (field === "fields") return "질문은 100개까지 만들 수 있어요.";
    if (field === "slots") return "부분 참석으로 고를 칸은 50개까지예요.";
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
    if (field === "closesAt") return "닫는 시각은 현재 시각과 여는 시각보다 늦어야 해요.";
    if (field === "opensAt") return "여는 시각을 다시 확인해 주세요.";
    if (field === "config") return "답변 설정을 확인해 주세요. 보기는 1–50개, 보기 문구는 1–100자, 안내 문구는 100자까지예요.";
  }
  if (isApiError(caught, "FIELD_LOCKED")) return LOCKED_COPY;
  if (conflictReason(caught) === "EVENT_PERIOD_REQUIRED") return "행사 날짜를 먼저 정해 주세요.";
  if (isApiError(caught, "CONFLICT")) {
    return "지금은 바꿀 수 없어요. 다른 질문이 표시 조건으로 쓰고 있거나, 신청서 설정을 따르는 질문이에요.";
  }
  if (isApiError(caught, "INVALID_STATE_TRANSITION")) return "끝난 행사에서는 신청을 열 수 없어요.";
  if (isApiError(caught, "CONCURRENT_MODIFICATION")) return "다른 사람이 먼저 바꿨어요. 다시 확인해 주세요.";
  if (isMissing(caught)) return "신청서를 찾을 수 없어요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}

function isMissing(caught: unknown): boolean {
  return isApiError(caught) && (caught.code === "RESOURCE_NOT_FOUND" || caught.status === 404);
}
