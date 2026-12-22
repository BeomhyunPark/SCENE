import { eventKind } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import { addField, putSetup, reorderFields, updateField, type FormDetail, type FormField, type FormSetup } from "../../api/forms";
import { QUESTION_BUNDLES, baseRewording, bundleInputs, childQuestionsToNarrow, participantsOnly, type QuestionBundle } from "./questionBundles";

/** The form after each write, so the screen follows even when a later one fails. */
type OnStep = (detail: FormDetail) => void;

/**
 * Saves the setup, whose questions the server makes. 구분 just turned on (#1303): the 보호자·아이
 * questions already there are for 참가자 only. A form with applications keeps its conditions, so
 * those stay asked of everyone.
 */
export async function applySetup(eventId: string, formId: string, setup: FormSetup, onStep: OnStep): Promise<FormDetail> {
  let detail = await putSetup(eventId, formId, setup);
  onStep(detail);
  const when = participantsOnly(detail.fields);
  if (when && !detail.locked) {
    for (const field of childQuestionsToNarrow(detail.fields)) {
      detail = await updateField(eventId, formId, field.fieldId, { showWhen: when });
      onStep(detail);
    }
  }
  return detail;
}

/** Adds the bundle's questions the form lacks and words the base question for it (DEC-129, #1298). */
export async function applyBundle(eventId: string, form: FormDetail, bundle: QuestionBundle, onStep: OnStep): Promise<FormDetail> {
  let detail = form;
  const base = baseRewording(bundle, form.fields);
  for (const input of bundleInputs(bundle, form.fields)) {
    detail = await addField(eventId, form.formId, input);
    onStep(detail);
  }
  if (base) {
    detail = await updateField(eventId, form.formId, base.fieldId, { label: base.label });
    onStep(detail);
  }
  return detail;
}

/**
 * The first questions of a form (DEC-146): the setup's, 개인정보 동의 among them, then the bundles the
 * event's kind starts with. The general consent stays last, after everything it covers.
 */
export async function startQuestions(
  eventId: string,
  formId: string,
  eventType: EventType | null,
  setup: FormSetup,
  onStep: OnStep,
): Promise<FormDetail> {
  let detail = await applySetup(eventId, formId, setup, onStep);
  const keys = eventKind(eventType).startBundles;
  if (keys.length === 0 || detail.locked) return detail;
  const before = detail.fields.length;
  for (const bundle of QUESTION_BUNDLES.filter((item) => keys.includes(item.key))) {
    detail = await applyBundle(eventId, detail, bundle, onStep);
  }
  const ordered = [...detail.fields].sort((left, right) => left.position - right.position);
  const consent = ordered.find((field) => field.presetKey === "CONSENT");
  if (consent && detail.fields.length > before && ordered[ordered.length - 1] !== consent) {
    const ids = ordered.filter((field) => field !== consent).map((field) => field.fieldId);
    detail = await reorderFields(eventId, formId, [...ids, consent.fieldId]);
    onStep(detail);
  }
  return detail;
}

/** True when the form asks 개인정보 동의, the generated question or one the operator made. */
export function asksConsent(fields: readonly FormField[]): boolean {
  return fields.some((field) => !field.hidden && field.presetActive !== false && "style" in field.config && field.config.style === "CONSENT");
}
