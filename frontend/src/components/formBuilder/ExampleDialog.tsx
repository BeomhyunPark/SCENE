import { useMemo, useState } from "react";
import type { EventDetail } from "../../api/events";
import type { FormField } from "../../api/forms";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { ApplyCard } from "../apply/ApplyFrame";
import { AnswerFields } from "../apply/AnswerFields";
import { SECTION_TITLES, applySections } from "../apply/applySections";
import { useAnswerDraft } from "../apply/useAnswerDraft";
import { exampleFields, examplesFor, type FormExample } from "./formExamples";
import type { ImportedForm } from "../../api/formImport";
import { usePhotoPicker } from "../usePhotoPicker";
import { ImportPanel, ImportResult } from "./FormImport";
import { useFormImportAvailable } from "./useFormImportAvailable";
import { importRows, importedExample } from "./importedForm";
import { SparkleIcon } from "../Icon";
import "../ParticipantGate.css";
import "./ExampleDialog.css";

/**
 * 신청서 예시 (#1385): the ready-made forms of the event's kind, each shown as a participant will see it.
 * The first line brings an old form in instead (DEC-175); what was put in and read stays until it closes.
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
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<ImportedForm | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [oldText, setOldText] = useState("");
  const pick = usePhotoPicker("캡처");
  const canImport = useFormImportAvailable();
  const { example, fields } = examples.find((item) => item.example.key === picked) ?? examples[0]!;
  const warning = error ? (
    <p className="form-examples__error" role="alert">
      {error}
    </p>
  ) : null;
  if (imported) {
    const old = importedExample(imported, off, event);
    return (
      <div className={`form-examples form-import${opened ? " form-examples--opened" : ""}`}>
        <ConfirmDialog
          title={old.name}
          onClose={onClose}
          dismiss="닫기"
          dismissDisabled={pending}
          scroll
          actions={
            <DialogAction variant="primary" loading={pending} onClick={() => onUse(old)}>
              확인
            </DialogAction>
          }
        >
          {warning}
          <ImportResult
            rows={importRows(imported, event)}
            notice={imported.notice}
            off={off}
            onOff={setOff}
            disabled={pending}
            onBack={() => {
              setImported(null);
              setOpened(true);
            }}
            onPreview={() => setOpened(true)}
          />
          <div className="form-examples__side">
            <button type="button" className="form-examples__back scene-press scene-press--text" onClick={() => setOpened(false)}>
              질문 목록
            </button>
            <ExamplePreview key={[...off].join()} name={old.name} fields={exampleFields(old, event)} notice={old.notice} />
          </div>
        </ConfirmDialog>
      </div>
    );
  }
  return (
    <div className={`form-examples${importing ? " form-examples--importing" : ""}${opened ? " form-examples--opened" : ""}`}>
      <ConfirmDialog
        title="신청서 예시"
        onClose={onClose}
        dismiss="닫기"
        dismissDisabled={pending}
        scroll
        actions={
          importing ? undefined : (
            <DialogAction className="form-examples__use" variant="primary" loading={pending} onClick={() => onUse(example)}>
              확인
            </DialogAction>
          )
        }
      >
        {warning}
        <ul className="form-examples__list" aria-label="예시">
          {canImport ? (
            <li>
              <button
                type="button"
                className="form-examples__item form-examples__item--import"
                aria-pressed={importing}
                onClick={() => {
                  setImporting(true);
                  setOpened(true);
                }}
              >
                <span className="form-examples__name">
                  쓰던 구글 폼 옮기기
                  <SparkleIcon size={16} />
                </span>
                <span className="form-examples__summary">캡처나 복사한 글로</span>
              </button>
            </li>
          ) : null}
          {examples.map((item) => (
            <li key={item.example.key}>
              <button
                type="button"
                className="form-examples__item"
                aria-pressed={!importing && item.example.key === example.key}
                onClick={() => {
                  setImporting(false);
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
          {importing ? (
            <ImportPanel
              eventId={event.eventId}
              text={oldText}
              onText={setOldText}
              pick={pick}
              onRead={(form) => {
                setImported(form);
                setOff(new Set());
                setOpened(false);
              }}
            />
          ) : (
            <ExamplePreview key={example.key} name={example.name} fields={fields} />
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** The example as a participant fills it in. Nothing typed here is kept. */
function ExamplePreview({ name, fields, notice = "" }: { name: string; fields: FormField[]; notice?: string }) {
  const draft = useAnswerDraft(fields);
  return (
    <section className="form-examples__preview apply" aria-label={`${name} 미리보기`}>
      {notice ? <p className="form-import__notice">{notice}</p> : null}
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
