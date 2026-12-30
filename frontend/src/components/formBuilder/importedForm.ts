import { cohortQuestion, eventWords } from "../../api/eventWords";
import type { ImportedForm, ImportedQuestion, ImportUse } from "../../api/formImport";
import { eventDays } from "../eventDays";
import type { ExampleEvent, FormExample } from "./formExamples";
import { NEWCOMER_LABEL } from "./formPreset";
import { dropdown, phone, question, type BundleQuestion } from "./questionBundles";
import { OPTIONS_MAX, kindMode } from "./setupStart";
import { enabledFeatures } from "../../api/eventFeatures";

/** One line of the list: a question as it is, or what the app asks in place of one or more of them. */
export type ImportRow = {
  key: string;
  title: string;
  use: ImportUse | null;
  /** The old form's questions it stands for. None when the app asks it and the old form did not. */
  from: ImportedQuestion[];
  /** Always asked: 이름, 전화, 개인정보 동의. */
  fixed: boolean;
  /** Asked only after these answers to the row `key`, and off while that row is. */
  after: { key: string; title: string; answers: string[] } | null;
};

export const NOTICE_KEY = "notice";

const FIXED: readonly ImportUse[] = ["NAME", "PHONE", "CONSENT"];
/** These keep the operator's words ("아이 이름"). */
const OWN_TITLE: readonly ImportUse[] = ["NAME", "PHONE"];

const USE_TITLES: Record<Exclude<ImportUse, "COHORT">, string> = {
  NAME: "이름",
  PHONE: "전화",
  GENDER: "성별",
  UNIT: "소속",
  ATTENDANCE: "참석 일정",
  LODGING: "숙박",
  TRANSPORT: "이동 방법",
  CONSENT: "개인정보 동의",
};

/** What this event's form cannot ask, or has no word for, stays a question of its own. */
function usable({ use, label }: ImportedQuestion, event: ExampleEvent): ImportUse | null {
  const days = eventDays(event).length;
  if (use === "UNIT") return label === "소속" ? null : use;
  if (use === "LODGING") return days > 1 ? use : null;
  if (use === "ATTENDANCE") {
    const byDay = kindMode({ eventType: event.eventType, features: enabledFeatures(event) }) === "DAYS";
    return days >= (byDay ? 2 : 1) && days <= OPTIONS_MAX ? use : null;
  }
  return use;
}

/** "소속 셀" is a 셀: the setup puts 소속 before the word itself. */
const unitWord = (label: string) => label.replace(/^소속\s+/, "");

export function importRows(form: ImportedForm, event: ExampleEvent): ImportRow[] {
  const rows: ImportRow[] = [];
  const titleOf = (use: ImportUse) => (use === "COHORT" ? cohortQuestion(eventWords(event.words).keys.cohort).label : USE_TITLES[use]);
  for (const item of form.questions) {
    const use = usable(item, event);
    const same = use && rows.find((row) => row.use === use);
    if (same) same.from.push(item);
    else
      rows.push({
        key: String(item.number),
        title: use === "UNIT" ? unitWord(item.label) : use && !OWN_TITLE.includes(use) ? titleOf(use) : item.label,
        use,
        from: [item],
        fixed: use !== null && FIXED.includes(use),
        after: null,
      });
  }
  // The app asks these of every form, also when the captures left them out.
  const missing = (use: ImportUse): ImportRow[] =>
    rows.some((row) => row.use === use) ? [] : [{ key: use, title: titleOf(use), use, from: [], fixed: true, after: null }];
  const all = [...missing("NAME"), ...missing("PHONE"), ...rows, ...missing("CONSENT")];
  for (const row of all) row.after = opener(row, all);
  return all;
}

/**
 * The row whose answer opens this one. The app can hold the condition on a question of its own or a
 * 소속 list; its other questions are worded otherwise, and two rows with one title cannot be told apart.
 */
function opener(row: ImportRow, rows: readonly ImportRow[]): ImportRow["after"] {
  const when = row.use === null ? row.from[0]?.when : null;
  const from = when && rows.find((other) => other.from.some((item) => item.number === when.question));
  if (!when || !from || (from.use !== null && from.use !== "UNIT")) return null;
  if (rows.some((other) => other !== from && titleKey(other.title) === titleKey(from.title))) return null;
  return { key: from.key, title: from.title, answers: when.answers.map((answer) => (from.use === "UNIT" && isNewcomer(answer) ? NEWCOMER_LABEL : answer)) };
}

const titleKey = (title: string) => title.normalize("NFC").replace(/\s+/g, "");

/** Whether the row goes into the form: checked, and so is the one that opens it. */
export function rowOn(row: ImportRow, rows: readonly ImportRow[], off: ReadonlySet<string>): boolean {
  if (row.fixed) return true;
  if (off.has(row.key)) return false;
  const from = row.after && rows.find((other) => other.key === row.after!.key);
  return !from || rowOn(from, rows, off);
}

function ownQuestion({ from, after }: ImportRow): BundleQuestion {
  const item = from[0]!;
  // Its condition could not be kept, so nobody it is not for has to answer.
  const required = item.required && !(item.when && !after);
  const choices = { ...dropdown(item.options), allowOther: item.allowOther };
  const made = ((): BundleQuestion => {
    switch (item.type) {
      case "PHONE":
        return phone(item.label);
      case "SHORT_TEXT":
        return question(item.label, { answerType: "SHORT_TEXT", required, config: { format: "NONE", placeholder: null } });
      case "LONG_TEXT":
        return question(item.label, { answerType: "LONG_TEXT", required, config: { placeholder: null } });
      case "SINGLE_CHOICE":
        return question(item.label, { answerType: "SINGLE_CHOICE", required, config: { ...choices, display: "LIST" } });
      case "MULTI_CHOICE":
        return question(item.label, { answerType: "MULTI_CHOICE", required, config: { ...choices, minSelect: 0, maxSelect: null } });
      case "DROPDOWN":
        return question(item.label, { answerType: "DROPDOWN", required, config: dropdown(item.options) });
      case "YES_NO":
      case "CONSENT":
        return question(item.label, { answerType: "YES_NO", required, config: { style: item.type, yesLabel: null, noLabel: null } });
      case "NUMBER":
        return question(item.label, { answerType: "NUMBER", required, config: { min: null, max: null, unit: null } });
      case "DATE":
        return question(item.label, { answerType: "DATE", required, config: { includeTime: false, min: null, max: null } });
    }
  })();
  return { ...made, required, description: item.description || null, ...(after ? { after: { title: after.title, answer: after.answers } } : {}) };
}

const isNewcomer = (name: string) => titleKey(name) === NEWCOMER_LABEL;

/** The chosen rows as a form to start from, so the preview and the saving are those of 신청서 예시. */
export function importedExample(form: ImportedForm, off: ReadonlySet<string>, event: ExampleEvent): FormExample {
  const rows = importRows(form, event);
  const on = rows.filter((row) => rowOn(row, rows, off));
  const of = (use: ImportUse) => on.find((row) => row.use === use);
  const unit = of("UNIT");
  const ways = of("TRANSPORT")?.from.flatMap((item) => item.transport) ?? [];
  return {
    key: "import",
    name: "가져온 신청서",
    summary: "",
    labels: { NAME: of("NAME")!.title, PHONE: of("PHONE")!.title },
    gender: of("GENDER") !== undefined,
    cohort: of("COHORT") ? undefined : false,
    ...(unit
      ? {
          units: {
            word: unit.title,
            names: unit.from[0]!.options.filter((name) => !isNewcomer(name)),
            newcomer: unit.from[0]!.options.some(isNewcomer),
          },
        }
      : {}),
    partial: of("ATTENDANCE") !== undefined,
    lodging: of("LODGING") !== undefined,
    transport: { groupBus: ways.includes("GROUP_BUS"), car: ways.includes("CAR"), publicTransit: ways.includes("PUBLIC_TRANSIT") },
    questions: on.filter((row) => row.use === null).map(ownQuestion),
    ...(form.notice && !off.has(NOTICE_KEY) ? { notice: form.notice } : {}),
  };
}
