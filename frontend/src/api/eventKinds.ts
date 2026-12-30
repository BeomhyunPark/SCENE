import type { EventFeature } from "./eventFeatures";
import type { EventType } from "./events";
import { DEFAULT_WORD_KEYS, type EventWordKeys } from "./eventWords";
import type { SetupColumn } from "./forms";

/**
 * What the kind of event picked at creation suggests and starts with (#1296, #1297). Every table that
 * reads the event type takes its answer from here: 기능 추천, the form setup's first values, the
 * generated questions' wording, 질문 묶음, 팀 이름 제안, 데려간 사람, the 숙소 task, and the words
 * the event starts with (#1302).
 *
 * A kind only proposes (DEC-003). Once the operator saves a form setup, turns a feature on or names a
 * team, the event's stored value wins and nothing here is read for it again. The server never
 * branches on the type, so this table lives on the screen alone.
 *
 * 수련회 keeps every value it had before this file. An event made before the type was asked (`null`)
 * is `LEGACY`: the 수련회 form and wording, with nothing suggested.
 */
export type BundleKey = "GUARDIAN" | "CHILD" | "OVERSEAS";

/** Which place the generated questions name (DEC-128). */
export type PlaceWording = "RETREAT" | "CAMP" | "NEUTRAL";

/**
 * The day table a new form setup starts with. `STAY`: arrive for dinner and 집회, full days between,
 * leave after lunch. `DAYTIME`: lunch each day. `FULL`: three meals each day.
 */
export type DayShape = "STAY" | "DAYTIME" | "FULL";

/**
 * How partial attendance is asked (#1328). `RANGE`: an arrival and a departure slot, for an event
 * people stay at. `DAYS`: only the days they come, for an event people go home from each day. `NONE`:
 * everyone comes for all of it, so the card has no 참석 방식.
 */
export type AttendanceWay = "RANGE" | "DAYS" | "NONE";

export type FormStart = {
  gender: boolean;
  /** Whether a new setup starts with 부분 참석 on. Always false for `NONE`. */
  partial: boolean;
  attendance: AttendanceWay;
  /** `ALWAYS` asks 숙박 제외 from the start; `WITH_ROOMS` only while 숙소 is on. */
  lodging: "ALWAYS" | "WITH_ROOMS";
  /**
   * `ALWAYS` asks how people travel from the start; `WITH_RIDES` only while 차량 is on. `BUS_WITH_RIDES`
   * is for children (user 2026-12-21: a parent brings them and takes them home, so 자차·카풀·대중교통
   * mean nothing): while 차량 is on it starts with 단체 이동 차량 alone. `NEVER`: not asked.
   */
  transport: "ALWAYS" | "WITH_RIDES" | "BUS_WITH_RIDES" | "NEVER";
  days: DayShape;
  /**
   * Asks 구분 first (#1303): 교사 apply on the same form without the 보호자·아이 questions and can
   * lead a 반.
   */
  roles: boolean;
  /**
   * The day table's columns a new setup starts with (#1320), every one checked each day. Missing is
   * the usual 아침·점심·저녁·집회 in the `days` shape.
   */
  columns?: readonly SetupColumn[];
  /** What a new setup calls its two units of 소속 (#1320). Missing is 중그룹 and 셀. */
  units?: readonly [string, string];
  /** A new setup's 소속 list ends with 새가족 (#1320). Missing is true; children's events have none. */
  newcomer?: boolean;
};

export type EventKind = {
  /** Features worth suggesting in 기능 더하기 (#1007, #1209). 숙소 is dropped for a one-day event. */
  features: readonly EventFeature[];
  form: FormStart;
  place: PlaceWording;
  /** 질문 묶음 shown first for this kind (DEC-129). */
  bundles: readonly BundleKey[];
  /** 질문 묶음 a new form already has (DEC-146): children cannot apply without their 보호자. */
  startBundles: readonly BundleKey[];
  /** Names offered in 팀 추가 (#1273). */
  teams: readonly string[];
  /** The 귀가 desk asks 데려간 사람 (DEC-133). */
  pickup: boolean;
  /**
   * What two days or more mean for the suggested tasks. `LODGING`: people sleep there, so 숙소 확정 is
   * suggested and the place is booked half a year ahead. `PLACE`: the place is booked early, with no
   * 숙소 task. `DAY`: people go home each day, so neither.
   */
  stay: "LODGING" | "PLACE" | "DAY";
  /**
   * The words a new event of this kind starts with (#1302): stored on the event at create, changed in
   * 행사 정보 after that. 수련회 and an event without a kind keep 또래·집회·조.
   */
  words: EventWordKeys;
  /**
   * A trip abroad (#1343): 만들기 asks its time zone, and 차량 is called 차량·항공편, as its board and
   * the participant card say, because 항공편 live there (DEC-134).
   */
  abroad: boolean;
};

const COMMON_TEAMS = ["찬양팀", "방송팀", "진행팀", "식사팀", "차량팀", "기도팀"];
const TRIP_TEAMS = ["사역팀", "공연팀", "미디어팀", "기도팀", "회계팀", "의료팀"];

const RETREAT_FORM: FormStart = { gender: true, partial: true, attendance: "RANGE", lodging: "ALWAYS", transport: "ALWAYS", days: "STAY", roles: false };

const KINDS: Record<EventType, EventKind> = {
  RETREAT: {
    features: ["groups", "rooms", "meals", "checkin", "fees"],
    form: RETREAT_FORM,
    place: "RETREAT",
    bundles: [],
    startBundles: [],
    teams: COMMON_TEAMS,
    pickup: false,
    stay: "LODGING",
    words: DEFAULT_WORD_KEYS,
    abroad: false,
  },
  CAMP: {
    features: ["groups", "rooms", "meals", "checkin", "fees"],
    form: { gender: true, partial: true, attendance: "RANGE", lodging: "WITH_ROOMS", transport: "BUS_WITH_RIDES", days: "STAY", roles: true, newcomer: false },
    place: "CAMP",
    bundles: ["GUARDIAN", "CHILD"],
    startBundles: ["GUARDIAN", "CHILD"],
    teams: ["진행팀", "찬양팀", "방송팀", "식사팀", "안전팀", "차량팀"],
    pickup: true,
    stay: "LODGING",
    words: { cohort: "GRADE", meeting: "MEETING", group: "GROUP" },
    abroad: false,
  },
  BIBLE_SCHOOL: {
    features: ["groups", "meals", "checkin"],
    form: {
      gender: true,
      partial: false,
      attendance: "DAYS",
      lodging: "WITH_ROOMS",
      transport: "NEVER",
      days: "DAYTIME",
      roles: true,
      // A day of 성경학교 (user 2026-12-21): no breakfast or dinner, 예배 in the morning.
      columns: [
        { key: "worship", label: null, kind: "WORSHIP", start: "10:00" },
        { key: "lunch", label: null, kind: "LUNCH", start: "12:00" },
      ],
      units: ["반", "조"],
      newcomer: false,
    },
    place: "NEUTRAL",
    bundles: ["GUARDIAN", "CHILD"],
    startBundles: ["GUARDIAN", "CHILD"],
    teams: ["교사팀", "찬양팀", "간식팀", "안전팀", "진행팀", "차량팀"],
    pickup: true,
    stay: "DAY",
    words: { cohort: "AGE", meeting: "WORSHIP", group: "CLASS" },
    abroad: false,
  },
  VISION_TRIP: {
    features: ["groups", "rooms", "rides", "wrapup", "fees"],
    form: { gender: true, partial: false, attendance: "NONE", lodging: "WITH_ROOMS", transport: "NEVER", days: "FULL", roles: false },
    place: "NEUTRAL",
    bundles: ["OVERSEAS"],
    startBundles: [],
    teams: TRIP_TEAMS,
    pickup: false,
    stay: "LODGING",
    words: { cohort: "COHORT", meeting: "MEETING", group: "TEAM" },
    abroad: true,
  },
  SHORT_TERM_MISSION: {
    // 항공편 is in 차량 (DEC-134): a mission flies, so it is suggested here as on a 비전트립.
    features: ["groups", "rooms", "rides", "wrapup", "fees"],
    form: { gender: true, partial: false, attendance: "NONE", lodging: "WITH_ROOMS", transport: "NEVER", days: "FULL", roles: false },
    place: "NEUTRAL",
    bundles: ["OVERSEAS"],
    startBundles: [],
    teams: TRIP_TEAMS,
    pickup: false,
    stay: "LODGING",
    words: { cohort: "COHORT", meeting: "MEETING", group: "TEAM" },
    abroad: true,
  },
  OUTREACH: {
    features: ["groups", "rides", "checkin"],
    form: { gender: true, partial: false, attendance: "NONE", lodging: "WITH_ROOMS", transport: "WITH_RIDES", days: "DAYTIME", roles: false },
    place: "NEUTRAL",
    bundles: [],
    startBundles: [],
    teams: ["전도팀", "찬양팀", "안내팀", "미디어팀", "기도팀", "간식팀"],
    pickup: false,
    stay: "PLACE",
    words: { cohort: "COHORT", meeting: "MEETING", group: "TEAM" },
    abroad: false,
  },
  WORKSHOP: {
    features: ["checkin", "wrapup", "fees"],
    form: { gender: false, partial: true, attendance: "DAYS", lodging: "WITH_ROOMS", transport: "NEVER", days: "DAYTIME", roles: false },
    place: "NEUTRAL",
    bundles: [],
    startBundles: [],
    teams: ["진행팀", "접수팀", "안내팀", "방송팀", "식사팀", "기도팀"],
    pickup: false,
    stay: "PLACE",
    words: { cohort: "AFFILIATION", meeting: "SESSION", group: "GROUP" },
    abroad: false,
  },
  OTHER: {
    features: [],
    form: { gender: false, partial: false, attendance: "DAYS", lodging: "WITH_ROOMS", transport: "WITH_RIDES", days: "DAYTIME", roles: false },
    place: "NEUTRAL",
    bundles: [],
    startBundles: [],
    teams: COMMON_TEAMS,
    pickup: false,
    stay: "PLACE",
    words: DEFAULT_WORD_KEYS,
    abroad: false,
  },
};

/** An event made before the type was asked: what it always had, and no suggestion. */
const LEGACY: EventKind = {
  features: [],
  form: RETREAT_FORM,
  place: "RETREAT",
  bundles: [],
  startBundles: [],
  teams: COMMON_TEAMS,
  pickup: false,
  stay: "PLACE",
  words: DEFAULT_WORD_KEYS,
  abroad: false,
};

export function eventKind(type: EventType | null | undefined): EventKind {
  return type ? KINDS[type] : LEGACY;
}

/** What the 차량 feature is called in this kind of event (#1343). */
export function ridesName(type: EventType | null | undefined): "차량" | "차량·항공편" {
  return eventKind(type).abroad ? "차량·항공편" : "차량";
}

/** The words a create sends (#1302), or nothing for 또래·집회·조 so a 수련회 sends what it always sent. */
export function wordsToSend(words: EventWordKeys): EventWordKeys | undefined {
  const same = (Object.keys(DEFAULT_WORD_KEYS) as (keyof EventWordKeys)[]).every((key) => words[key] === DEFAULT_WORD_KEYS[key]);
  return same ? undefined : words;
}
