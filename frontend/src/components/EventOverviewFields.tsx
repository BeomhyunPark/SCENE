import type { OverviewDraft } from "../api/eventOverview";
import "./EventCreate.css";

/**
 * 목적 · 대상 · 예산 (#1208), shared by 행사 만들기 and 행사 설정. Plain boxes, all optional. The budget is
 * typed in 만 원.
 */
export function EventOverviewFields({
  idPrefix,
  value,
  optional,
  budgetInvalid,
  onChange,
}: {
  idPrefix: string;
  value: OverviewDraft;
  /** Adds "(선택)" to each label, as on 행사 만들기. */
  optional?: boolean;
  budgetInvalid?: boolean;
  onChange: (next: OverviewDraft) => void;
}) {
  const mark = optional ? " (선택)" : "";
  return (
    <>
      <div className="event-create__field">
        <label className="event-create__label" htmlFor={`${idPrefix}-purpose`}>
          목적{mark}
        </label>
        <span className="event-create__control">
          <input
            id={`${idPrefix}-purpose`}
            value={value.purpose}
            maxLength={200}
            placeholder="새가족과 친해지기"
            onChange={(event) => onChange({ ...value, purpose: event.target.value })}
          />
        </span>
      </div>
      <div className="event-create__dates">
        <div className="event-create__field">
          <label className="event-create__label" htmlFor={`${idPrefix}-audience`}>
            대상{mark}
          </label>
          <span className="event-create__control">
            <input
              id={`${idPrefix}-audience`}
              value={value.audience}
              maxLength={100}
              placeholder="청년부 30명"
              onChange={(event) => onChange({ ...value, audience: event.target.value })}
            />
          </span>
        </div>
        <div className="event-create__field">
          <label className="event-create__label" htmlFor={`${idPrefix}-budget`}>
            예산{mark}
          </label>
          <span className="event-create__control">
            <input
              id={`${idPrefix}-budget`}
              value={value.budget}
              inputMode="decimal"
              placeholder="300"
              aria-invalid={budgetInvalid || undefined}
              aria-describedby={budgetInvalid ? `${idPrefix}-budget-error` : undefined}
              onChange={(event) => onChange({ ...value, budget: event.target.value })}
            />
            <span className="event-create__unit" aria-hidden="true">
              만 원
            </span>
          </span>
          {budgetInvalid ? (
            <p id={`${idPrefix}-budget-error`} className="event-create__error" role="alert">
              예산은 숫자로 넣어 주세요.
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
