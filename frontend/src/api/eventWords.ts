/**
 * The words one event uses (#1302, DEC-142), stored on the event and the same on every screen: what the
 * 또래 question asks, what the fourth slot of a day is called, and what a group and its people are
 * called. The server sends the keys (`words` on the event and on the participant home); an event that
 * never chose, and a response from before the words existed, reads 또래·집회·조, the words every event
 * had. The kind of event only proposes them at create (eventKinds.ts); after that the event's own wins.
 */
export type CohortWord = "COHORT" | "AGE" | "GRADE" | "AFFILIATION";
export type MeetingWord = "GATHERING" | "WORSHIP" | "SESSION" | "MEETING";
export type GroupWord = "GROUP" | "CLASS" | "TEAM";

export type EventWordKeys = { cohort: CohortWord; meeting: MeetingWord; group: GroupWord };

export const DEFAULT_WORD_KEYS: EventWordKeys = { cohort: "COHORT", meeting: "GATHERING", group: "GROUP" };

export type EventWords = {
  keys: EventWordKeys;
  /** 또래, 나이, 학년, 소속: the question and every column and filter that shows its answer. */
  cohort: string;
  /** 집회, 예배, 세션, 모임: the fourth slot of a day. */
  meeting: string;
  /** 조, 반, 팀 */
  group: string;
  /** 조장, 교사, 팀장 */
  leader: string;
  /** 부조장, 보조 교사, 부팀장 */
  deputy: string;
  /** 조원, 반원, 팀원 */
  member: string;
  /** 운영진 팀(#1273): 운영팀 while the participants' groups are 팀 too, so the two never read alike. */
  staffTeam: string;
};

const COHORT: Record<CohortWord, string> = { COHORT: "또래", AGE: "나이", GRADE: "학년", AFFILIATION: "소속" };
const MEETING: Record<MeetingWord, string> = { GATHERING: "집회", WORSHIP: "예배", SESSION: "세션", MEETING: "모임" };
const GROUP: Record<GroupWord, { group: string; leader: string; deputy: string; member: string }> = {
  GROUP: { group: "조", leader: "조장", deputy: "부조장", member: "조원" },
  CLASS: { group: "반", leader: "교사", deputy: "보조 교사", member: "반원" },
  TEAM: { group: "팀", leader: "팀장", deputy: "부팀장", member: "팀원" },
};

export const COHORT_WORDS = Object.keys(COHORT) as CohortWord[];
export const MEETING_WORDS = Object.keys(MEETING) as MeetingWord[];
export const GROUP_WORDS = Object.keys(GROUP) as GroupWord[];

export function cohortWordLabel(key: CohortWord): string {
  return COHORT[key];
}

export function meetingWordLabel(key: MeetingWord): string {
  return MEETING[key];
}

/** "조·조장", "반·교사", "팀·팀장" for the setting's options. */
export function groupWordLabel(key: GroupWord): string {
  return `${GROUP[key].group}·${GROUP[key].leader}`;
}

/** One object per set of words: every screen under it draws again when the words are a new object. */
const made = new Map<string, EventWords>();

export function eventWords(keys?: Partial<EventWordKeys> | null, groupsOn = false): EventWords {
  const filled = parseWordKeys(keys);
  const id = [filled.cohort, filled.meeting, filled.group, groupsOn].join("|");
  const known = made.get(id);
  if (known) return known;
  const words: EventWords = {
    keys: filled,
    cohort: COHORT[filled.cohort],
    meeting: MEETING[filled.meeting],
    ...GROUP[filled.group],
    staffTeam: groupsOn && filled.group === "TEAM" ? "운영팀" : "팀",
  };
  made.set(id, words);
  return words;
}

export const DEFAULT_WORDS: EventWords = eventWords(DEFAULT_WORD_KEYS);

function pick<K extends string>(value: unknown, table: Record<K, unknown>, fallback: K): K {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(table, value) ? (value as K) : fallback;
}

/** The keys a response carries; anything missing or unknown is the first word. */
export function parseWordKeys(value: unknown): EventWordKeys {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    cohort: pick(record.cohort, COHORT, "COHORT"),
    meeting: pick(record.meeting, MEETING, "GATHERING"),
    group: pick(record.group, GROUP, "GROUP"),
  };
}

type Particle = "을" | "를" | "이" | "가" | "은" | "는" | "과" | "와" | "으로" | "로" | "이에요" | "예요";

/** `word` with the particle that fits its last syllable: josa("반", "가") is "반이", josa("조장", "로") "조장으로". */
export function josa(word: string, particle: Particle): string {
  const last = word.charCodeAt(word.length - 1);
  const hangul = last >= 0xac00 && last <= 0xd7a3;
  const coda = hangul ? (last - 0xac00) % 28 : 0;
  const closed = coda !== 0;
  switch (particle) {
    case "을":
    case "를":
      return word + (closed ? "을" : "를");
    case "이":
    case "가":
      return word + (closed ? "이" : "가");
    case "은":
    case "는":
      return word + (closed ? "은" : "는");
    case "과":
    case "와":
      return word + (closed ? "과" : "와");
    case "이에요":
    case "예요":
      return word + (closed ? "이에요" : "예요");
    default:
      return word + (closed && coda !== 8 ? "으로" : "로");
  }
}

/** The default name of the group at board position `index` (0-based): "1조", "1반", "1팀". */
export function groupPositionName(index: number, words: Pick<EventWords, "group">): string {
  return `${index + 1}${words.group}`;
}

/**
 * The 또래 question a new form asks for the word, as the server writes it (FieldRules.cohortConfig):
 * 또래 keeps what it always had, 나이 takes one or two digits, 학년 and 소속 short text.
 */
export function cohortQuestion(key: CohortWord): {
  label: string;
  description: string | null;
  config: { maxLength: number; format: "DIGITS" | "NONE"; placeholder: string; minLength?: number };
} {
  switch (key) {
    case "AGE":
      return { label: "나이", description: "나이를 숫자로 적어 주세요.", config: { maxLength: 2, format: "DIGITS", minLength: 1, placeholder: "예: 6" } };
    case "GRADE":
      return { label: "학년", description: null, config: { maxLength: 10, format: "NONE", placeholder: "예: 초3" } };
    case "AFFILIATION":
      return { label: "소속", description: null, config: { maxLength: 50, format: "NONE", placeholder: "예: 청년부" } };
    default:
      return { label: "또래", description: "출생연도 뒤 두 자리를 적어 주세요.", config: { maxLength: 2, format: "DIGITS", placeholder: "예: 94" } };
  }
}

/** The hint in a board's name search, with the answer this event's 또래 question takes: "예: 김하늘, 초3". */
export function nameSearchExample(words: Pick<EventWords, "keys">): string {
  return `예: 김하늘, ${cohortQuestion(words.keys.cohort).config.placeholder.replace("예: ", "")}`;
}

/**
 * `text` with 집회 said as the event's word, particles fitted: sayMeeting("집회가 있는 날", "세션") is
 * "세션이 있는 날". For long fixed sentences where 집회 sits in the middle.
 */
export function sayMeeting(text: string, meeting: string): string {
  if (meeting === "집회") return text;
  return text.replace(/집회(으로|로|가|이|를|을|는|은|와|과)?/g, (_, particle?: Particle) => (particle ? josa(meeting, particle) : meeting));
}

const WORD = /(부조장|조장|조원|또래|집회|조|팀)(이에요|예요|으로|로|가|이|를|을|는|은|와|과)?/g;
const HANGUL = /[가-힣]/;
/** Words that start with 조 and are not a group: 조건, 조정, 조직, 조회 … */
const NOT_GROUP = /^[건정직회용금심합절각사언식치퇴리항명류기작율미]/;

/**
 * `text` in the event's words (#1302): 조·조장·부조장·조원, 또래 and 집회 become the event's own, with the
 * particle after each fitted ("조가" → "반이", "조장으로" → "교사로"). Only for the app's own fixed
 * sentences: a name a person typed never goes through here (a 조 surname stays). With 또래·집회·조 the
 * text comes back as it was.
 */
export function say(text: string, w: EventWords): string {
  const { cohort, meeting, group } = w.keys;
  if (cohort === "COHORT" && meeting === "GATHERING" && group === "GROUP" && w.staffTeam === "팀") return text;
  return text.replace(WORD, (match: string, word: string, particle: Particle | undefined, offset: number, whole: string) => {
    if (word === "팀") {
      // 팀 in the app's own sentences is always the operators' team (#1273); 찬양팀, 팀장 stay.
      if (offset > 0 && HANGUL.test(whole[offset - 1])) return match;
      if (!particle && /^[장원]/.test(whole.slice(offset + 1))) return match;
      return particle ? josa(w.staffTeam, particle) : w.staffTeam;
    }
    if (word === "조") {
      // 강조, 구조, 노조 …: a 조 inside a longer word is left alone, and so are 조건, 조정 ….
      if (offset > 0 && HANGUL.test(whole[offset - 1])) return match;
      if (!particle && NOT_GROUP.test(whole.slice(offset + 1))) return match;
    }
    const next =
      word === "부조장" ? w.deputy : word === "조장" ? w.leader : word === "조원" ? w.member : word === "또래" ? w.cohort : word === "집회" ? w.meeting : w.group;
    return particle ? josa(next, particle) : next;
  });
}

/** A tag (or a call) that says the fixed parts in the event's words and leaves `${values}` as they are. */
export type Say = (strings: TemplateStringsArray | string, ...values: unknown[]) => string;

export function sayer(w: EventWords): Say {
  return (strings, ...values) => {
    if (typeof strings === "string") return say(strings, w);
    return strings.reduce((out, chunk, index) => out + say(chunk, w) + (index < values.length ? String(values[index]) : ""), "");
  };
}

/** `say` with the default words: what every caller outside an event gets. */
export const plain: Say = sayer(DEFAULT_WORDS);
