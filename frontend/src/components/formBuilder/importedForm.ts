import type { AnswerType, FormField } from "../../api/forms";
import { exampleFields, type ExampleEvent, type FormExample } from "./formExamples";
import { dropdown, question, type BundleQuestion } from "./questionBundles";

/** What an imported question is to the app: one the form asks anyway, or part of the setup. */
export type ImportUse = "NAME" | "PHONE" | "COHORT" | "GENDER" | "UNIT" | "ATTENDANCE" | "TRANSPORT" | "CONSENT";
export type ImportTransport = "GROUP_BUS" | "CAR" | "PUBLIC_TRANSIT";

/** One question the AI read from the operator's old form. */
export type ImportedQuestion = {
  number: number;
  label: string;
  type: AnswerType | "PHONE";
  required: boolean;
  options: string[];
  allowOther: boolean;
  use: ImportUse | null;
  transport: ImportTransport[];
  when: { question: number; answer: string } | null;
};

export type ImportedForm = { notice: string; questions: ImportedQuestion[] };

/** One line of the list: a question as it is, or what the app asks in place of one or more of them. */
export type ImportRow = { key: string; title: string; use: ImportUse | null; from: ImportedQuestion[]; fixed: boolean };

const USE_TITLES: Record<ImportUse, string> = {
  NAME: "이름",
  PHONE: "전화",
  COHORT: "또래",
  GENDER: "성별",
  UNIT: "소속",
  ATTENDANCE: "참석 일정",
  TRANSPORT: "이동 방법",
  CONSENT: "개인정보 동의",
};

export function importRows(form: ImportedForm): ImportRow[] {
  const rows: ImportRow[] = [];
  for (const item of form.questions) {
    const same = item.use && rows.find((row) => row.use === item.use);
    if (same) same.from.push(item);
    else
      rows.push({
        key: String(item.number),
        title: item.use && item.use !== "UNIT" ? USE_TITLES[item.use] : item.label,
        use: item.use,
        from: [item],
        fixed: item.use === "NAME" || item.use === "PHONE" || item.use === "CONSENT",
      });
  }
  return rows;
}

function ownQuestion(item: ImportedQuestion, all: readonly ImportedQuestion[]): BundleQuestion {
  const base = { required: item.required };
  const made = ((): BundleQuestion => {
    switch (item.type) {
      case "PHONE":
        return question(item.label, { ...base, answerType: "SHORT_TEXT", config: { maxLength: 50, format: "PHONE", placeholder: null } });
      case "SHORT_TEXT":
        return question(item.label, { ...base, answerType: "SHORT_TEXT", config: { format: "NONE", placeholder: null } });
      case "LONG_TEXT":
        return question(item.label, { ...base, answerType: "LONG_TEXT", config: { placeholder: null } });
      case "SINGLE_CHOICE":
        return question(item.label, { ...base, answerType: "SINGLE_CHOICE", config: { ...dropdown(item.options), allowOther: item.allowOther, display: "LIST" } });
      case "MULTI_CHOICE":
        return question(item.label, { ...base, answerType: "MULTI_CHOICE", config: { ...dropdown(item.options), allowOther: item.allowOther, minSelect: 0, maxSelect: null } });
      case "DROPDOWN":
        return question(item.label, { ...base, answerType: "DROPDOWN", config: dropdown(item.options) });
      case "YES_NO":
        return question(item.label, { ...base, answerType: "YES_NO", config: { style: "YES_NO", yesLabel: null, noLabel: null } });
      case "NUMBER":
        return question(item.label, { ...base, answerType: "NUMBER", config: { min: null, max: null, unit: null } });
      default:
        return question(item.label, { ...base, answerType: item.type, config: { includeTime: false, min: null, max: null } });
    }
  })();
  const opener = item.when && all.find((other) => other.number === item.when!.question);
  if (!opener || !item.when) return made;
  const answer = opener.type === "YES_NO" ? item.when.answer === "예" : item.when.answer;
  return { ...made, after: { title: opener.label, answer } };
}

/** "소속 셀" names a 셀: the setup puts 소속 before the word itself. */
function unitWord(label: string): string {
  return label.replace(/^소속\s+/, "").trim() || label;
}

/** The chosen rows as a form to start from, so the preview and the saving are those of 신청서 예시. */
export function importedExample(form: ImportedForm, off: ReadonlySet<string>): FormExample {
  const rows = importRows(form).filter((row) => row.fixed || !off.has(row.key));
  const of = (use: ImportUse) => rows.find((row) => row.use === use);
  const unit = of("UNIT")?.from[0];
  const modes = of("TRANSPORT")?.from.flatMap((item) => item.transport) ?? [];
  const own = rows.filter((row) => row.use === null).map((row) => row.from[0]!);
  return {
    key: "import",
    name: "가져온 신청서",
    summary: "",
    gender: Boolean(of("GENDER")),
    cohort: of("COHORT") ? undefined : false,
    ...(unit ? { units: { word: unitWord(unit.label), names: unit.options } } : {}),
    partial: Boolean(of("ATTENDANCE")),
    lodging: Boolean(of("ATTENDANCE")),
    transport: { groupBus: modes.includes("GROUP_BUS"), car: modes.includes("CAR"), publicTransit: modes.includes("PUBLIC_TRANSIT") },
    questions: own.map((item) => ownQuestion(item, own)),
  };
}

export function importedFields(form: ImportedForm, off: ReadonlySet<string>, event: ExampleEvent): FormField[] {
  return exampleFields(importedExample(form, off), event);
}
