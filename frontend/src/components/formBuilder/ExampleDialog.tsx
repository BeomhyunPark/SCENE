import { useMemo, useState } from "react";
import type { EventDetail } from "../../api/events";
import type { FormField } from "../../api/forms";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { ApplyCard } from "../apply/ApplyFrame";
import { AnswerFields } from "../apply/AnswerFields";
import { SECTION_TITLES, applySections } from "../apply/applySections";
import { useAnswerDraft } from "../apply/useAnswerDraft";
import { exampleFields, examplesFor, type FormExample } from "./formExamples";
import "../ParticipantGate.css";
import "./ExampleDialog.css";

/**
 * 신청서 예시 (#1385): the ready-made forms of the event's kind, each shown as a participant will see it.
 * On a phone the list comes first and picking one opens its preview.
 */
export function ExampleDialog({
  event,
  pending,
  error,
  onUse,
  onClose,
}: {
  event: EventDetail;
  pending: boolean;
  error: string;
  onUse: (example: FormExample) => void;
  onClose: () => void;
}) {
  const examples = useMemo(() => examplesFor(event).map((example) => ({ example, fields: exampleFields(example, event) })), [event]);
  const [picked, setPicked] = useState(examples[0]!.example.key);
  const [opened, setOpened] = useState(false);
  const { example, fields } = examples.find((item) => item.example.key === picked) ?? examples[0]!;
  return (
    <div className={`form-examples${opened ? " form-examples--opened" : ""}`}>
      <ConfirmDialog
        title="신청서 예시"
        onClose={onClose}
        dismiss="닫기"
        dismissDisabled={pending}
        scroll
        actions={
          <DialogAction className="form-examples__use" variant="primary" loading={pending} onClick={() => onUse(example)}>
            이 예시 가져다 쓰기
          </DialogAction>
        }
      >
        {error ? (
          <p className="form-examples__error" role="alert">
            {error}
          </p>
        ) : null}
        <ul className="form-examples__list" aria-label="예시">
          {examples.map((item) => (
            <li key={item.example.key}>
              <button
                type="button"
                className="form-examples__item"
                aria-pressed={item.example.key === example.key}
                onClick={() => {
                  setPicked(item.example.key);
                  setOpened(true);
                }}
              >
                <span className="form-examples__name">
                  {item.example.name}
                  <span>질문 {item.fields.length}개</span>
                </span>
                <span className="form-examples__summary">{item.example.summary}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="form-examples__side">
          <button type="button" className="form-examples__back scene-press scene-press--text" onClick={() => setOpened(false)}>
            예시 목록
          </button>
          <ExamplePreview key={example.key} name={example.name} fields={fields} />
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** The example as a participant fills it in. Nothing typed here is kept. */
function ExamplePreview({ name, fields }: { name: string; fields: FormField[] }) {
  const draft = useAnswerDraft(fields);
  return (
    <section className="form-examples__preview apply" aria-label={`${name} 미리보기`}>
      {applySections(draft.shown, false).map((section, index) => (
        <ApplyCard key={section.key} number={index + 1} title={SECTION_TITLES[section.key]}>
          <div className="participant-gate__fields">
            <AnswerFields fields={section.fields} draft={draft} />
          </div>
        </ApplyCard>
      ))}
    </section>
  );
}
