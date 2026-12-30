import { useId, useState, type FormEvent } from "react";
import type { FormField } from "../../api/forms";
import { Button } from "../Button";
import { FieldPrivacyWarning } from "../FieldPrivacyWarning";
import { Select } from "../Select";
import "../RowMenu.css";
import { sentenceLines } from "../sentenceLines";
import { ConditionPicker } from "./ConditionPicker";
import { followUpsOf } from "./followUps";
import {
  TYPE_CHOICES,
  draftProblem,
  hasOptions,
  newOption,
  typeChoice,
  withIncludeTime,
  withTypeChoice,
  type EventPeriod,
  type OptionDraft,
  type QuestionDraft,
  type TypeChoice,
} from "./questionDraft";

/** "신청이" for the registration form, "응답이" for the survey: the same lock, said in the form's own words. */
type Incoming = "신청" | "응답";

/**
 * Add or edit one CUSTOM question. `targets` are the questions before it that a condition may
 * point at. `locked` is the form's edit lock; it only restricts what already existed.
 */
export function QuestionEditor({
  initial,
  isNew,
  locked,
  incoming = "신청",
  period,
  targets,
  pending,
  serverError,
  fields = [],
  fieldId,
  onSave,
  onFollowUp,
  onCancel,
}: {
  initial: QuestionDraft;
  isNew: boolean;
  locked: boolean;
  /** What arrived and locked the form: 신청 (default) or 응답 for the survey. */
  incoming?: Incoming;
  period: EventPeriod;
  targets: FormField[];
  pending: boolean;
  serverError: string;
  /** Every question of the form and this one's id, to list what already follows each option. */
  fields?: FormField[];
  fieldId?: string;
  onSave: (draft: QuestionDraft) => void;
  /**
   * 이어질 질문 추가 under an option: `index` counts the written options, `changed` tells whether this
   * question has to be saved first. Without it the options offer no follow-ups.
   */
  onFollowUp?: (draft: QuestionDraft, index: number, changed: boolean) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  // After the first save attempt the check runs live, so a fixed draft clears its message at once (#526).
  const [checked, setChecked] = useState(false);
  const problem = checked ? (draftProblem(draft) ?? "") : "";
  const lockExisting = locked && !isNew;
  const lockedType = `${incoming}이 들어와서 유형은 바꿀 수 없어요.`;
  const lockedOption = `${incoming}이 들어와서 지울 수 없어요. 숨기기를 써 주세요.`;
  const lockedCondition = `${incoming}이 들어와서 표시 조건은 바꿀 수 없어요.`;
  // #1018: answers already stored keep fitting the question.
  const lockedSetting = `${incoming}이 들어와서 바꿀 수 없어요.`;
  const set = <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const idBase = isNew ? "new-question" : "edit-question";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!draftProblem(draft)) onSave(draft);
  }

  function addFollowUp(option: OptionDraft) {
    setChecked(true);
    if (draftProblem(draft)) return;
    const written = draft.options.filter((item) => item.label.trim());
    onFollowUp?.(draft, written.indexOf(option), isNew || JSON.stringify(draft) !== JSON.stringify(initial));
  }

  function changeType(choice: TypeChoice) {
    setDraft((current) => withTypeChoice(current, choice, period));
  }

  function updateOption(key: string, patch: Partial<OptionDraft>) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option) => (option.key === key ? { ...option, ...patch } : option)),
    }));
  }

  const message = problem || serverError;

  return (
    <form className="question-editor" onSubmit={submit} aria-label={isNew ? "새 질문" : "질문 수정"}>
      <div className="question-editor__row">
        <label htmlFor={`${idBase}-label`}>질문</label>
        <input
          id={`${idBase}-label`}
          value={draft.label}
          aria-invalid={message.length > 0}
          onChange={(change) => set("label", change.target.value)}
        />
        <FieldPrivacyWarning label={draft.label} />
      </div>
      <div className="question-editor__row">
        <label htmlFor={`${idBase}-description`}>설명 (선택)</label>
        <input
          id={`${idBase}-description`}
          value={draft.description}
          onChange={(change) => set("description", change.target.value)}
        />
        <FieldPrivacyWarning label={draft.description} />
      </div>
      <div className="question-editor__inline">
        <div className="question-editor__row">
          <label htmlFor={`${idBase}-type`}>답변 유형</label>
          <Select
            id={`${idBase}-type`}
            value={typeChoice(draft)}
            disabled={lockExisting}
            title={lockExisting ? lockedType : undefined}
            options={TYPE_CHOICES}
            onChange={(value) => changeType(value as TypeChoice)}
          />
        </div>
        <label className="question-editor__check">
          <input type="checkbox" checked={draft.required} onChange={(change) => set("required", change.target.checked)} />
          필수
        </label>
      </div>
      {lockExisting ? <p className="question-editor__hint">{lockedType}</p> : null}

      <TypeSettings
        draft={draft}
        stored={lockExisting ? initial : null}
        lockedSetting={lockedSetting}
        idBase={idBase}
        set={set}
      />

      {hasOptions(draft.answerType) ? (
        <fieldset className="question-editor__options">
          <legend>보기</legend>
          {draft.options.map((option, index) => (
            <OptionRow
              key={option.key}
              id={`${idBase}-option-${option.key}`}
              name={`보기 ${index + 1}`}
              option={option}
              targets={targets}
              locked={locked && Boolean(option.optionId)}
              lockedOption={lockedOption}
              lockedSetting={lockedSetting}
              followUps={fieldId && option.optionId ? followUpsOf(fieldId, option.optionId, fields) : []}
              pending={pending}
              onChange={(patch) => updateOption(option.key, patch)}
              onRemove={() =>
                setDraft((current) => ({ ...current, options: current.options.filter((item) => item.key !== option.key) }))
              }
              onFollowUp={onFollowUp ? () => addFollowUp(option) : undefined}
            />
          ))}
          {locked ? <p className="question-editor__hint">{sentenceLines(lockedOption)}</p> : null}
          <Button
            type="button"
            variant="secondary"
            size={32}
            onClick={() => setDraft((current) => ({ ...current, options: [...current.options, newOption()] }))}
          >
            보기 추가
          </Button>
        </fieldset>
      ) : null}

      {targets.length > 0 ? (
        <>
          <ConditionPicker
            id={`${idBase}-condition`}
            label="이 질문을 보여 줄 조건"
            value={draft.showWhen}
            targets={targets}
            disabled={lockExisting}
            onChange={(next) => set("showWhen", next)}
          />
          {lockExisting ? <p className="question-editor__hint">{lockedCondition}</p> : null}
        </>
      ) : null}

      {message ? (
        <p className="registration-setup__alert" role="alert">
          {sentenceLines(message)}
        </p>
      ) : null}
      <div className="registration-setup__actions">
        <Button type="submit" variant="primary" size={40} loading={pending}>
          {isNew ? "질문 추가" : "저장"}
        </Button>
        <Button type="button" variant="tertiary" size={40} onClick={onCancel}>
          취소
        </Button>
      </div>
    </form>
  );
}

/** One option: its words, the questions that follow it, and behind "⋯" the settings few options need. */
function OptionRow({
  id,
  name,
  option,
  targets,
  locked,
  lockedOption,
  lockedSetting,
  followUps,
  pending,
  onChange,
  onRemove,
  onFollowUp,
}: {
  id: string;
  /** "보기 1" */
  name: string;
  option: OptionDraft;
  targets: FormField[];
  /** A stored option once applications arrived. */
  locked: boolean;
  lockedOption: string;
  lockedSetting: string;
  followUps: FormField[];
  pending: boolean;
  onChange: (patch: Partial<OptionDraft>) => void;
  onRemove: () => void;
  onFollowUp?: () => void;
}) {
  // An option that uses one of the settings opens with them in view.
  const [open, setOpen] = useState(Boolean(option.group || option.end || option.hidden || option.showWhen));
  const settingsId = useId();
  return (
    <div className="question-editor__option">
      <div className="question-editor__option-head">
        <input aria-label={name} value={option.label} onChange={(change) => onChange({ label: change.target.value })} />
        <button
          type="button"
          className="row-menu__trigger scene-press scene-press--quiet"
          aria-label={`${name} 설정`}
          aria-expanded={open}
          aria-controls={open ? settingsId : undefined}
          onClick={() => setOpen((current) => !current)}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="4.5" cy="10" r="1.5" fill="currentColor" />
            <circle cx="10" cy="10" r="1.5" fill="currentColor" />
            <circle cx="15.5" cy="10" r="1.5" fill="currentColor" />
          </svg>
        </button>
      </div>
      <FieldPrivacyWarning label={option.label} />
      {open ? (
        <div className="question-editor__option-settings" id={settingsId}>
          <input
            aria-label={`${name} 묶음`}
            placeholder="묶음 (예: 1월 22일)"
            value={option.group}
            onChange={(change) => onChange({ group: change.target.value })}
          />
          <label className="question-editor__check">
            <input
              type="checkbox"
              checked={option.end}
              disabled={locked}
              title={locked ? lockedSetting : undefined}
              onChange={(change) => onChange({ end: change.target.checked })}
            />
            여기서 끝
          </label>
          {option.optionId ? (
            <label className="question-editor__check">
              <input type="checkbox" checked={option.hidden} onChange={(change) => onChange({ hidden: change.target.checked })} />
              숨기기
            </label>
          ) : null}
          <Button
            type="button"
            variant="tertiary"
            size={32}
            disabled={locked}
            title={locked ? lockedOption : undefined}
            aria-label={`${name} 지우기`}
            onClick={onRemove}
          >
            지우기
          </Button>
          {targets.length > 0 ? (
            <ConditionPicker
              id={id}
              label={`${name} 표시 조건`}
              value={option.showWhen}
              targets={targets}
              disabled={locked}
              onChange={(next) => onChange({ showWhen: next })}
            />
          ) : null}
        </div>
      ) : null}
      {onFollowUp ? (
        <div className="question-editor__follow-ups">
          {followUps.length > 0 ? (
            <ul aria-label={`${option.label} 다음 질문`}>
              {followUps.map((field) => (
                <li key={field.fieldId}>{field.label}</li>
              ))}
            </ul>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size={32}
            disabled={pending || !option.label.trim()}
            aria-label={option.label.trim() ? `${option.label.trim()} 이어질 질문 추가` : `${name} 이어질 질문 추가`}
            onClick={onFollowUp}
          >
            이어질 질문 추가
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function TypeSettings({
  draft,
  stored,
  lockedSetting,
  idBase,
  set,
}: {
  draft: QuestionDraft;
  /** The saved question once applications arrived, or null while its settings stay open. */
  stored: QuestionDraft | null;
  /** The tooltip of a setting that is locked. */
  lockedSetting: string;
  idBase: string;
  set: <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]) => void;
}) {
  const field = (key: keyof QuestionDraft, label: string, inputMode?: "numeric", type = "text") => (
    <div className="question-editor__row">
      <label htmlFor={`${idBase}-${key}`}>{label}</label>
      <input
        id={`${idBase}-${key}`}
        type={type}
        inputMode={inputMode}
        value={String(draft[key])}
        onChange={(change) => set(key, change.target.value as never)}
      />
    </div>
  );
  switch (draft.answerType) {
    case "SHORT_TEXT":
      if (draft.format === "PHONE") return null;
      return (
        <div className="question-editor__inline">
          <div className="question-editor__row">
            <label htmlFor={`${idBase}-format`}>입력 형식</label>
            <Select
              id={`${idBase}-format`}
              value={draft.format}
              options={[
                { value: "NONE", label: "제한 없음" },
                { value: "DIGITS", label: "숫자만" },
              ]}
              onChange={(value) => set("format", value as QuestionDraft["format"])}
            />
          </div>
          {field("maxLength", "최대 글자 수 (1–200)", "numeric")}
          {field("placeholder", "입력 예시")}
        </div>
      );
    case "LONG_TEXT":
      return (
        <div className="question-editor__inline">
          {field("maxLength", "최대 글자 수 (1–2000)", "numeric")}
          {field("placeholder", "입력 예시")}
        </div>
      );
    case "SINGLE_CHOICE":
      return (
        <div className="question-editor__inline">
          <div className="question-editor__row">
            <label htmlFor={`${idBase}-display`}>보여 주는 방식</label>
            <Select
              id={`${idBase}-display`}
              value={draft.display}
              options={[
                { value: "LIST", label: "목록" },
                { value: "BUTTONS", label: "버튼" },
              ]}
              onChange={(value) => set("display", value as QuestionDraft["display"])}
            />
          </div>
          <OtherToggle draft={draft} locked={Boolean(stored?.allowOther)} lockedSetting={lockedSetting} set={set} />
        </div>
      );
    case "MULTI_CHOICE":
      return (
        <div className="question-editor__inline">
          {field("minSelect", "최소 선택 수", "numeric")}
          {field("maxSelect", "최대 선택 수", "numeric")}
          <OtherToggle draft={draft} locked={Boolean(stored?.allowOther)} lockedSetting={lockedSetting} set={set} />
        </div>
      );
    case "DROPDOWN":
      return null;
    case "DATE":
    case "DATE_RANGE": {
      const type = draft.includeTime ? "datetime-local" : "date";
      return (
        <>
          <IncludeTime draft={draft} locked={stored !== null} lockedSetting={lockedSetting} set={set} />
          <div className="question-editor__inline">
            {field("min", "고를 수 있는 처음", undefined, type)}
            {field("max", "고를 수 있는 끝", undefined, type)}
          </div>
        </>
      );
    }
    case "NUMBER":
      return (
        <div className="question-editor__inline">
          {field("min", "최솟값", "numeric")}
          {field("max", "최댓값", "numeric")}
          {field("unit", "단위 (예: 명)")}
        </div>
      );
    case "YES_NO":
      return (
        <div className="question-editor__inline">
          <div className="question-editor__row">
            <label htmlFor={`${idBase}-style`}>모양</label>
            <Select
              id={`${idBase}-style`}
              value={draft.style}
              options={[
                { value: "YES_NO", label: "예/아니요" },
                { value: "CONSENT", label: "동의 체크" },
              ]}
              onChange={(value) => set("style", value as QuestionDraft["style"])}
            />
          </div>
          {draft.style === "YES_NO" ? (
            <>
              {field("yesLabel", "'예' 문구")}
              {field("noLabel", "'아니요' 문구")}
            </>
          ) : (
            <p className="question-editor__hint">필수로 두면 체크해야 신청할 수 있어요.</p>
          )}
        </div>
      );
  }
}

function OtherToggle({
  draft,
  locked,
  lockedSetting,
  set,
}: {
  draft: QuestionDraft;
  /** 기타 was on when applications arrived: it may not be turned off. */
  locked: boolean;
  lockedSetting: string;
  set: <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]) => void;
}) {
  return (
    <label className="question-editor__check" title={locked ? lockedSetting : undefined}>
      <input
        type="checkbox"
        checked={draft.allowOther}
        disabled={locked}
        onChange={(change) => set("allowOther", change.target.checked)}
      />
      기타(직접 입력) 받기
    </label>
  );
}

/** Converts the bounds when time is turned on or off. */
function IncludeTime({
  draft,
  locked,
  lockedSetting,
  set,
}: {
  draft: QuestionDraft;
  locked: boolean;
  lockedSetting: string;
  set: <K extends keyof QuestionDraft>(key: K, value: QuestionDraft[K]) => void;
}) {
  return (
    <label className="question-editor__check" title={locked ? lockedSetting : undefined}>
      <input
        type="checkbox"
        checked={draft.includeTime}
        disabled={locked}
        onChange={(change) => {
          const next = withIncludeTime(draft, change.target.checked);
          set("includeTime", next.includeTime);
          set("min", next.min);
          set("max", next.max);
        }}
      />
      시간도 받기
    </label>
  );
}
