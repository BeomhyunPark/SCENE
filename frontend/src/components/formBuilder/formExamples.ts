import type { EventDetail, EventType } from "../../api/events";
import { cohortQuestion, eventWords, type EventWords } from "../../api/eventWords";
import {
  addField,
  deleteField,
  pinnedConsents,
  putSetup,
  putStartNotice,
  reorderFields,
  updateField,
  type FieldInput,
  type FormDetail,
  type FormField,
  type FormSetup,
} from "../../api/forms";
import type { BundleKey } from "../../api/eventKinds";
import { enabledFeatures } from "../../api/eventFeatures";
import { eventDays } from "../eventDays";
import { PRESET_ORDER, consentWording, generatePreset } from "./formPreset";
import { presetWording } from "./presetWording";
import {
  EMERGENCY_CONTACT,
  QUESTION_BUNDLES,
  baseRewording,
  dropdown,
  missingQuestions,
  participantsOnly,
  phone,
  question,
  questionInput,
  yesNo,
  type BundleQuestion,
} from "./questionBundles";
import { OPTIONS_MAX, initialSetup } from "./setupStart";

/** One question of an example. `child`: about the child, so a 교사 is not asked it. */
type ExampleQuestion = BundleQuestion & { child?: boolean };

/**
 * A ready-made form to start from (#1385), for an operator who has never written one: they see how it
 * reads to a participant, take it whole, and turn off what they do not need. It is made of the same
 * parts as any form: the setup's questions, the question bundles, and a few of its own.
 */
export type FormExample = {
  key: string;
  name: string;
  /** What it asks, in a few words. */
  summary: string;
  /** Left out of an event with fewer days. */
  minDays?: number;
  roles?: boolean;
  /** Missing takes the kind's own start. */
  gender?: boolean;
  /** `false` turns the 또래 question off; otherwise it may be worded for the example. */
  cohort?: false | { label?: string; placeholder: string | null };
  /** Other words for the two questions every form has: "아이 이름". */
  labels?: { NAME: string; PHONE: string };
  /** The list to pick one's own 소속 from, 새가족 at its end unless `newcomer` is false. */
  units?: { word: string; names: readonly string[]; newcomer?: boolean };
  partial?: boolean;
  lodging?: boolean;
  transport?: Partial<Pick<FormSetup["transport"], "groupBus" | "car" | "publicTransit">>;
  bundles?: readonly BundleKey[];
  questions?: readonly ExampleQuestion[];
  /** The 시작 안내. Missing leaves the form's own as it is. */
  notice?: string;
};

const text = (label: string, required = true): BundleQuestion =>
  question(label, { answerType: "SHORT_TEXT", required, config: { format: "NONE", placeholder: null } });
const long = (label: string, required = true): BundleQuestion =>
  question(label, { answerType: "LONG_TEXT", required, config: { placeholder: null } });
const one = (label: string, options: readonly string[]): BundleQuestion =>
  question(label, { answerType: "SINGLE_CHOICE", required: true, config: { ...dropdown(options), allowOther: false, display: "BUTTONS" } });
const many = (label: string, options: readonly string[], required = true): BundleQuestion =>
  question(label, { answerType: "MULTI_CHOICE", required, config: { ...dropdown(options), allowOther: false, minSelect: 0, maxSelect: null } });
const list = (label: string, options: readonly string[]): BundleQuestion =>
  question(label, { answerType: "DROPDOWN", required: true, config: dropdown(options) });
const consent = (label: string): BundleQuestion =>
  question(label, { answerType: "YES_NO", required: true, config: { style: "CONSENT", yesLabel: null, noLabel: null } });
const after = (title: string, answer: boolean | string, input: BundleQuestion): BundleQuestion => ({ ...input, after: { title, answer } });

const FAMILY: readonly BundleKey[] = ["GUARDIAN", "CHILD"];
const ADULT_SIZES = ["S", "M", "L", "XL", "2XL"];
const CHILD_SIZES = ["110", "120", "130", "140", "150", "S", "M", "L"];
const NAME_AND_PHONE = { gender: false, cohort: false } as const;

const RETREAT: readonly FormExample[] = [
  {
    key: "r1",
    name: "부분 참석과 이동까지 묻는 수련회",
    summary: "참석 일정, 숙박, 오가는 방법",
    partial: true,
    lodging: true,
    transport: { groupBus: true, car: true, publicTransit: true },
  },
  { key: "r2", name: "다 같이 가서 다 같이 오는 수련회", summary: "이름·전화·또래·성별만" },
  { key: "r3", name: "각자 모이는 수련회", summary: "자차·카풀·대중교통, 태울 수 있는 자리", transport: { car: true, publicTransit: true } },
  {
    key: "r4",
    name: "부서별로 모이는 수련회",
    summary: "부서, 새가족, 참석 일정, 숙박",
    // The setup's own 소속 list, so 새가족 and 조 편성 read it.
    units: { word: "부서", names: ["청년 1부", "청년 2부"] },
    partial: true,
    lodging: true,
  },
  {
    key: "r5",
    name: "선택 특강과 티셔츠가 있는 수련회",
    summary: "선택 특강, 티셔츠 사이즈",
    questions: [one("듣고 싶은 특강을 골라 주세요", ["말씀", "기도", "관계", "진로"]), list("티셔츠 사이즈", ADULT_SIZES)],
  },
];

const CAMP: readonly FormExample[] = [
  {
    key: "c1",
    name: "부분 참석과 단체 차량까지 묻는 캠프",
    summary: "아이와 교사, 보호자, 참석 일정, 단체 차량",
    roles: true,
    partial: true,
    transport: { groupBus: true },
    bundles: FAMILY,
  },
  { key: "c2", name: "모두 끝까지 함께하는 캠프", summary: "아이와 교사, 보호자, 단체 차량", roles: true, transport: { groupBus: true }, bundles: FAMILY },
  { key: "c3", name: "아이만 신청받는 캠프", summary: "아이, 보호자, 알레르기", bundles: FAMILY },
  {
    key: "c4",
    name: "학생이 직접 신청하는 캠프",
    summary: "중3·고등학생, 보호자 연락처, 참석 일정",
    cohort: { placeholder: "예: 고1" },
    partial: true,
    // 만 14세 이상이 스스로 동의하는 신청서라, 그 확인을 받으면 보호자 동의를 따로 묻지 않는다 (#1397, #1440).
    questions: [text("보호자 이름"), phone("보호자 연락처"), consent("만 14세 이상이에요")],
  },
  {
    key: "c5",
    name: "활동과 티셔츠를 고르는 캠프",
    summary: "아이와 교사, 보호자, 활동, 티셔츠 사이즈",
    roles: true,
    bundles: FAMILY,
    questions: [{ ...one("하고 싶은 활동을 골라 주세요", ["물놀이", "운동", "만들기", "요리"]), child: true }, list("티셔츠 사이즈", CHILD_SIZES)],
  },
];

const BIBLE_SCHOOL: readonly FormExample[] = [
  { key: "b1", name: "아이와 교사가 함께 신청하는 성경학교", summary: "보호자, 알레르기, 사진 동의", roles: true, bundles: FAMILY },
  { key: "b2", name: "아이만 신청받는 성경학교", summary: "보호자, 알레르기, 사진 동의", bundles: FAMILY },
  { key: "b3", name: "오는 날을 고르는 성경학교", summary: "아이와 교사, 보호자, 참석하는 날", minDays: 2, roles: true, partial: true, bundles: FAMILY },
  {
    key: "b4",
    name: "데리러 오는 사람을 받는 성경학교",
    summary: "보호자, 귀가할 때 함께 가는 사람",
    bundles: FAMILY,
    questions: [
      one("귀가할 때 누가 데리러 오나요?", ["보호자", "다른 사람"]),
      after("귀가할 때 누가 데리러 오나요?", "다른 사람", text("데리러 오는 사람 이름")),
      after("귀가할 때 누가 데리러 오나요?", "다른 사람", phone("데리러 오는 사람 연락처")),
    ],
  },
  {
    key: "b5",
    name: "친구를 초대하는 성경학교",
    summary: "보호자, 다니는 교회, 초대한 친구",
    bundles: FAMILY,
    questions: [yesNo("우리 교회에 다니나요?"), after("우리 교회에 다니나요?", false, text("초대한 친구 이름", false))],
  },
];

/** {행사} is the kind's own word: 비전트립 or 단기선교. */
const TRIP: readonly FormExample[] = [
  { key: "t1", name: "해외로 가는 {행사}", summary: "여권, 비상 연락처", bundles: ["OVERSEAS"] },
  { key: "t2", name: "국내로 가는 {행사}", summary: "비상 연락처", questions: EMERGENCY_CONTACT },
  {
    key: "t3",
    name: "맡을 일을 나누는 {행사}",
    summary: "여권, 비상 연락처, 하고 싶은 사역, 할 수 있는 외국어",
    bundles: ["OVERSEAS"],
    questions: [many("하고 싶은 사역", ["찬양", "어린이", "미디어", "의료", "통역"], false), text("할 수 있는 외국어", false)],
  },
  {
    key: "t4",
    name: "항공권을 함께 끊는 {행사}",
    summary: "여권, 비상 연락처, 항공권",
    bundles: ["OVERSEAS"],
    questions: [
      one("항공권을 어떻게 준비하나요?", ["함께 예약", "직접 예약"]),
      after("항공권을 어떻게 준비하나요?", "직접 예약", text("가는 항공편", false)),
      after("항공권을 어떻게 준비하나요?", "직접 예약", text("오는 항공편", false)),
    ],
  },
  {
    key: "t5",
    name: "지원서를 받는 {행사}",
    summary: "여권, 비상 연락처, 지원한 이유, 다녀온 경험",
    bundles: ["OVERSEAS"],
    questions: [
      long("지원한 이유"),
      yesNo("비전트립이나 단기선교에 다녀온 적이 있나요?"),
      after("비전트립이나 단기선교에 다녀온 적이 있나요?", true, long("다녀온 곳과 맡은 일")),
    ],
  },
];

const OUTREACH: readonly FormExample[] = [
  { key: "o1", name: "하고 싶은 일을 고르는 아웃리치", summary: "또래·성별, 하고 싶은 일", questions: [many("하고 싶은 일", ["전도", "찬양", "안내", "간식 준비"], false)] },
  { key: "o2", name: "오는 방법을 묻는 아웃리치", summary: "단체 차량을 타거나 따로 이동", transport: { groupBus: true } },
  { key: "o3", name: "참여 시간을 고르는 아웃리치", summary: "오전, 오후, 종일", questions: [one("언제 참여하나요?", ["종일", "오전", "오후"])] },
  {
    key: "o4",
    name: "봉사 경험을 묻는 아웃리치",
    summary: "해 본 봉사, 할 수 있는 일",
    questions: [yesNo("봉사해 본 적이 있나요?"), after("봉사해 본 적이 있나요?", true, text("해 본 봉사")), text("할 수 있는 일", false)],
  },
  { key: "o5", name: "이름과 전화만 받는 아웃리치", summary: "이름·전화", ...NAME_AND_PHONE },
];

const WORKSHOP: readonly FormExample[] = [
  { key: "w1", name: "참석하는 날을 고르는 워크숍", summary: "소속, 참석하는 날", minDays: 2, partial: true },
  { key: "w2", name: "강의를 골라 듣는 워크숍", summary: "소속, 듣고 싶은 강의", questions: [one("듣고 싶은 강의를 골라 주세요", ["강의 1", "강의 2", "강의 3"])] },
  {
    key: "w3",
    name: "여러 교회가 모이는 워크숍",
    summary: "교회 이름, 맡은 일",
    cohort: { label: "교회 이름", placeholder: null },
    questions: [list("교회에서 맡은 일", ["목회자", "사역자", "교사", "리더", "기타"])],
  },
  { key: "w4", name: "질문을 미리 받는 워크숍", summary: "소속, 강사에게 묻고 싶은 것", questions: [long("강사에게 묻고 싶은 것", false)] },
  { key: "w5", name: "이름과 전화만 받는 워크숍", summary: "이름·전화", ...NAME_AND_PHONE },
];

const OTHER: readonly FormExample[] = [
  { key: "e1", name: "이름과 전화만 받는 모임", summary: "이름·전화", ...NAME_AND_PHONE },
  { key: "e2", name: "오는 날을 고르는 모임", summary: "참석하는 날", minDays: 2, partial: true, ...NAME_AND_PHONE },
  {
    key: "e3",
    name: "처음 온 분을 반기는 모임",
    summary: "처음 오셨는지, 알게 된 길, 소속",
    ...NAME_AND_PHONE,
    questions: [
      yesNo("처음 오셨나요?"),
      after("처음 오셨나요?", true, list("어떻게 알고 오셨나요?", ["지인 소개", "교회 안내", "인터넷", "기타"])),
      after("처음 오셨나요?", false, text("소속", false)),
    ],
  },
  { key: "e4", name: "듣고 싶은 찬양을 받는 모임", summary: "듣고 싶은 찬양", ...NAME_AND_PHONE, questions: [text("듣고 싶은 찬양", false)] },
  { key: "e5", name: "프로그램을 고르는 모임", summary: "참여할 프로그램", ...NAME_AND_PHONE, questions: [many("참여할 프로그램을 모두 골라 주세요", ["프로그램 1", "프로그램 2", "프로그램 3"])] },
];

const EXAMPLES: Record<EventType, readonly FormExample[]> = {
  RETREAT,
  CAMP,
  BIBLE_SCHOOL,
  VISION_TRIP: TRIP.map((example) => ({ ...example, name: example.name.replace("{행사}", "비전트립") })),
  SHORT_TERM_MISSION: TRIP.map((example) => ({ ...example, name: example.name.replace("{행사}", "단기선교") })),
  OUTREACH,
  WORKSHOP,
  OTHER,
};

/** What an example needs to know about the event. */
export type ExampleEvent = Pick<EventDetail, "eventType" | "startDate" | "endDate" | "dates" | "features" | "words">;

/** The examples of the event's kind that fit its days. An event without a kind is a 수련회, as elsewhere. */
export function examplesFor(event: ExampleEvent): FormExample[] {
  const days = eventDays(event).length;
  return EXAMPLES[event.eventType ?? "RETREAT"].filter((example) => days >= (example.minDays ?? 1));
}

/** The kind's own start with only what the example asks turned on. */
export function exampleSetup(example: FormExample, event: ExampleEvent): FormSetup {
  const base = initialSetup(null, eventDays(event).length, { eventType: event.eventType, features: enabledFeatures(event) });
  return {
    ...base,
    // The current rules, also for a form made before them (#1385).
    version: 2,
    gender: example.gender ?? base.gender,
    roles: example.roles ?? false,
    ...(example.units ? { middleGroup: true, middleGroupWord: example.units.word, middleGroups: [...example.units.names], newcomerOption: example.units.newcomer ?? base.newcomerOption } : {}),
    attendance: {
      ...base.attendance,
      partial: (example.partial ?? false) && base.schedule.length <= OPTIONS_MAX,
      noLodging: example.lodging ?? false,
    },
    transport: {
      groupBus: false,
      worshipShuttle: false,
      car: false,
      publicTransit: false,
      support: false,
      partialByTime: true,
      ...example.transport,
    },
  };
}

type SystemWording = { label: string; description: string | null; placeholder: string | null; hidden: boolean };

/** How the example words 이름·전화·또래 before its bundles do. */
function systemWording(example: FormExample, words: EventWords): Record<string, SystemWording> {
  const cohort = cohortQuestion(words.keys.cohort);
  const own = example.cohort === false ? undefined : example.cohort;
  return {
    NAME: { label: example.labels?.NAME ?? "이름", description: null, placeholder: null, hidden: false },
    PHONE: { label: example.labels?.PHONE ?? "전화", description: null, placeholder: null, hidden: false },
    COHORT: {
      label: own?.label ?? cohort.label,
      description: cohort.description,
      placeholder: own ? own.placeholder : cohort.config.placeholder,
      hidden: example.cohort === false,
    },
  };
}

const LATE = new Set(PRESET_ORDER.slice(PRESET_ORDER.indexOf("ATTENDANCE"), PRESET_ORDER.indexOf("CONSENT")));

/** Who applies first, then when and how they come, then the 동의 questions. */
function arranged<T extends FormField>(fields: readonly T[]): T[] {
  const pinned = new Set(pinnedConsents(fields).map((field) => field.fieldId));
  const late = (field: T) => LATE.has(field.presetKey ?? "");
  const rest = fields.filter((field) => !pinned.has(field.fieldId));
  return [...rest.filter((field) => !late(field)), ...rest.filter(late), ...pinnedConsents(fields)] as T[];
}

type Step = { reword: string; label: string } | { add: FieldInput };

/**
 * The example's own questions in the order they are added. Each step is read against the form after
 * the one before, so the preview and the server's form take the same steps.
 */
function* steps(example: FormExample, start: readonly FormField[]): Generator<Step, void, readonly FormField[]> {
  let fields = start;
  for (const bundle of QUESTION_BUNDLES.filter((item) => example.bundles?.includes(item.key))) {
    const base = baseRewording(bundle, fields);
    if (base) fields = yield { reword: base.fieldId, label: base.label };
    for (const input of missingQuestions(bundle, fields)) fields = yield { add: questionInput(input, fields) };
  }
  for (const { child = false, ...input } of example.questions ?? []) fields = yield { add: questionInput(input, fields, child) };
}

/** The example's questions as its form will have them, for the preview and the question count. */
export function exampleFields(example: FormExample, event: ExampleEvent): FormField[] {
  const words = eventWords(event.words);
  const setup = exampleSetup(example, event);
  const idOf = (key: string) => `${example.key}-${key}`;
  const field = (id: string, rest: Partial<FormField>): FormField => ({
    fieldId: idOf(id),
    kind: "CUSTOM",
    systemKey: null,
    label: "",
    position: 0,
    answerType: "SHORT_TEXT",
    required: true,
    description: null,
    config: {},
    showWhen: null,
    hidden: false,
    presetKey: null,
    presetActive: null,
    ...rest,
  });
  const presets = generatePreset(
    setup,
    event.startDate ?? "",
    event.endDate ?? event.startDate ?? "",
    idOf,
    presetWording(event.eventType),
    words.meeting,
    consentWording(event.eventType, setup, enabledFeatures(event), words.group),
    event.dates,
  ).map(({ key, ...rest }) => field(key, { ...rest, presetKey: key, presetActive: true }));
  const configs = {
    NAME: { maxLength: 200, format: "NONE" },
    PHONE: { maxLength: 50, format: "PHONE" },
    COHORT: cohortQuestion(words.keys.cohort).config,
  } as const;
  const wording = systemWording(example, words);
  const system = (["NAME", "PHONE", "COHORT"] as const).map((key) => {
    const { placeholder, ...rest } = wording[key];
    return field(key, { ...rest, kind: "SYSTEM", systemKey: key, config: { ...configs[key], placeholder } });
  });
  const role = presets.filter((item) => item.presetKey === "ROLE");
  const ofParticipants = participantsOnly(role);
  let fields: readonly FormField[] = [
    ...role,
    ...system.map((item) => (item.systemKey === "COHORT" ? { ...item, showWhen: ofParticipants } : item)),
    ...presets.filter((item) => item.presetKey !== "ROLE"),
  ];
  const taken = steps(example, fields);
  for (let step = taken.next(); !step.done; step = taken.next(fields)) {
    const next = step.value;
    fields =
      "reword" in next
        ? fields.map((item) => (item.fieldId === next.reword ? { ...item, label: next.label } : item))
        : [...fields, added(field, next.add, fields.length)];
  }
  return arranged(fields)
    .filter((item) => !item.hidden)
    .map((item, position) => ({
      ...item,
      position,
      config: item.config.options ? { ...item.config, options: item.config.options.filter((option) => !option.hidden) } : item.config,
    }));
}

/** A question as the server stores it: options get ids, and a text a length. */
function added(field: (id: string, rest: Partial<FormField>) => FormField, { config, ...input }: FieldInput, index: number): FormField {
  const { options, ...rest } = config ?? {};
  return field(`q${index}`, {
    ...input,
    config: { ...rest, ...(options ? { options: options.map((option, at) => ({ group: null, hidden: false, showWhen: null, ...option, optionId: `opt_${at}` })) } : {}) },
  });
}

/**
 * Makes `form` the example: on a new form, or in place of the questions a form without applications
 * has. `onStep` gets the form after each write, so the screen can follow even when a later one fails.
 */
export async function applyExample(
  eventId: string,
  form: FormDetail,
  example: FormExample,
  event: ExampleEvent,
  onStep: (detail: FormDetail) => void,
): Promise<FormDetail> {
  let detail = form;
  const step = (next: FormDetail) => {
    detail = next;
    onStep(next);
    return next.fields;
  };
  // Last first: a condition only points at an earlier question.
  const own = inOrder(form.fields).filter((field) => field.kind === "CUSTOM" && field.presetKey === null);
  for (const field of own.reverse()) {
    await deleteField(eventId, form.formId, field.fieldId);
    step({ ...detail, fields: detail.fields.filter((item) => item.fieldId !== field.fieldId) });
  }
  step(await putSetup(eventId, form.formId, exampleSetup(example, event)));

  const wording = systemWording(example, eventWords(event.words));
  for (const field of detail.fields) {
    const want = wording[field.systemKey ?? ""];
    if (want) {
      const same =
        field.label === want.label &&
        field.description === want.description &&
        (field.config.placeholder ?? null) === want.placeholder &&
        field.hidden === want.hidden;
      if (!same) {
        const { placeholder, hidden, ...rest } = want;
        // 이름 and 전화 have no switch.
        const input = { ...rest, config: { placeholder }, ...(field.systemKey === "COHORT" ? { hidden } : {}) };
        step(await updateField(eventId, form.formId, field.fieldId, input));
      }
    } else if (field.hidden && field.presetActive === true) {
      step(await updateField(eventId, form.formId, field.fieldId, { hidden: false }));
    }
  }

  const taken = steps(example, inOrder(detail.fields));
  for (let next = taken.next(); !next.done; next = taken.next(inOrder(detail.fields))) {
    const action = next.value;
    step(
      "reword" in action
        ? await updateField(eventId, form.formId, action.reword, { label: action.label })
        : await addField(eventId, form.formId, action.add),
    );
  }

  const ids = arranged(inOrder(detail.fields)).map((field) => field.fieldId);
  if (ids.join() !== inOrder(detail.fields).map((field) => field.fieldId).join()) {
    step(await reorderFields(eventId, form.formId, ids));
  }
  if (example.notice !== undefined && example.notice !== (detail.startNotice ?? "")) {
    step(await putStartNotice(eventId, form.formId, example.notice));
  }
  return detail;
}

function inOrder(fields: readonly FormField[]): FormField[] {
  return [...fields].sort((left, right) => left.position - right.position);
}
