import { Fragment, useState } from "react";
import type { FormField } from "../../api/forms";
import { Button } from "../Button";
import { CompletionNotice } from "../CompletionNotice";
import { AnswerInput } from "../apply/AnswerInput";
import { RangeSummary } from "../apply/RangeSummary";
import { departureFieldId, rangeProblem } from "../apply/attendanceRange";
import { prune, type RawAnswer, type RawAnswers } from "../apply/answerModel";
import { screenFields } from "../apply/screenFields";
import { optionView } from "../apply/optionView";
import { consentNotes } from "../apply/consentNotes";
import { BirthDateField } from "../apply/BirthDateField";
import "../ParticipantGate.css";

/**
 * The form as a participant sees it right now. Answers stay in this component and are never
 * sent, so the operator can click through each branch.
 */
export function FormPreview({
  fields,
  startNotice,
  completionNotice,
  retentionMonths = 12,
}: {
  fields: FormField[];
  startNotice: string;
  completionNotice: string;
  /** 보관 기간 (#1395), told under each consent as on the public form. */
  retentionMonths?: number;
}) {
  // Same view the public form gets: hidden questions and hidden options are left out.
  const shownFields = fields
    .filter((field) => !field.hidden)
    .map((field) =>
      field.config.options
        ? { ...field, config: { ...field.config, options: field.config.options.filter((option) => !option.hidden) } }
        : field,
    );
  const [values, setValues] = useState<RawAnswers>({});
  const pruned = prune(shownFields, values);
  const shown = screenFields(shownFields, pruned);
  const departureId = departureFieldId(shownFields);
  // 카카오 없이 신청하면 동의 위에 생년월일을 묻는다(PublicApply), so the preview shows it too (#1440).
  const forChild = shown.some((field) => field.kind === "SYSTEM" && field.label === "아이 이름");
  const birthLabel = forChild ? "아이 생년월일" : "생년월일";
  const notes = consentNotes(shown, retentionMonths, [birthLabel]);
  const firstConsent = shown.find((field) => field.answerType === "YES_NO" && field.config.style === "CONSENT")?.fieldId;
  const [birthDate, setBirthDate] = useState("");

  function change(fieldId: string, next: RawAnswer) {
    setValues((current) => prune(shownFields, { ...current, [fieldId]: next }));
  }

  return (
    <section className="registration-setup__panel form-preview" aria-labelledby="form-preview-title">
      <div className="registration-setup__heading">
        <h3 id="form-preview-title">참가자 화면 미리보기</h3>
        <Button type="button" variant="tertiary" size={32} onClick={() => {
            setValues({});
            setBirthDate("");
          }}>
          처음부터
        </Button>
      </div>
      {/* One line (#498): the count of waiting questions was a calculation, not something to act on. */}
      <p className="registration-setup__note">여기서 고른 답은 저장하지 않아요.</p>
      <CompletionNotice text={noticeText(startNotice)} />
      <div className="participant-gate__fields form-preview__fields">
        {shown.map((field) => (
          <Fragment key={field.fieldId}>
            {field.fieldId === firstConsent ? (
              <BirthDateField
                id="preview-birth-date"
                label={birthLabel}
                placeholder={forChild ? "예: 20200315" : undefined}
                required={false}
                value={birthDate}
                error={null}
                onChange={setBirthDate}
              />
            ) : null}
            <AnswerInput
              field={field}
              {...optionView(field, shownFields, pruned)}
              value={pruned[field.fieldId]}
              error={field.fieldId === departureId ? rangeProblem(shownFields, pruned) : null}
              onChange={(next) => change(field.fieldId, next)}
              extra={field.fieldId === departureId ? <RangeSummary fields={shownFields} values={pruned} /> : null}
              consentNote={notes.get(field.fieldId) ?? null}
            />
          </Fragment>
        ))}
      </div>
      <div className="form-preview__done">
        <h4>신청을 마친 화면</h4>
        {noticeText(completionNotice) ? (
          <CompletionNotice text={noticeText(completionNotice)} />
        ) : (
          <p className="registration-setup__note">완료 안내를 쓰면 여기에 보여요.</p>
        )}
      </div>
    </section>
  );
}

/** A draft as the server will store it. */
function noticeText(draft: string): string {
  return draft.replace(/\r\n?/g, "\n").trim();
}
