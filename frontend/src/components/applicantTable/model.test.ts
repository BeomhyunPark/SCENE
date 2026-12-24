import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "../../api/rosterSheet";
import { participantKey, Workbook } from "./sheet";
import { EMPTY_OPERATION, type ApplicationTable, type TableColumn, type TableRow } from "../../api/applications";
import {
  bucketsOf,
  applyFilters,
  slotSummary,
  buildColumns,
  copyText,
  countBy,
  groupRows,
  crossCount,
  EMPTY_VIEW,
  HAS_MEMO,
  isAdded,
  isEdited,
  editedText,
  EDITED,
  EDITED_KEY,
  MEMO,
  NONE,
  OTHER,
  readView,
  sortRows,
  summarize,
  toggleSort,
  visibleColumns,
  writeView,
  type ColumnDef,
} from "./model";

function column(fieldId: string, label: string, answerType: TableColumn["answerType"], extra: Partial<TableColumn> = {}): TableColumn {
  return {
    fieldId,
    kind: "CUSTOM",
    systemKey: null,
    presetKey: null,
    label,
    position: 0,
    answerType,
    hidden: false,
    config: {},
    contact: false,
    ...extra,
  };
}

const option = (optionId: string, label: string, group: string | null = null, hidden = false) => ({
  optionId,
  label,
  group,
  hidden,
  showWhen: null,
});

const COLUMNS: TableColumn[] = [
  column("name", "이름", "SHORT_TEXT", { kind: "SYSTEM", systemKey: "NAME", position: 0 }),
  column("phone", "전화", "SHORT_TEXT", { kind: "SYSTEM", systemKey: "PHONE", position: 1, contact: true }),
  column("cohort", "또래", "SHORT_TEXT", { kind: "SYSTEM", systemKey: "COHORT", position: 2 }),
  column("gender", "성별", "SINGLE_CHOICE", {
    presetKey: "GENDER",
    position: 3,
    config: { options: [option("m", "남"), option("f", "여")] },
  }),
  column("middle", "중그룹", "SHORT_TEXT", { presetKey: "MIDDLE_GROUP", position: 4 }),
  column("cell", "셀", "SHORT_TEXT", { presetKey: "CELL", position: 5 }),
  column("attendance", "참석 방식", "SINGLE_CHOICE", {
    presetKey: "ATTENDANCE",
    position: 6,
    config: { options: [option("full", "전체 참석"), option("partial", "부분 참석")] },
  }),
  column("meals", "식사", "MULTI_CHOICE", {
    position: 7,
    config: {
      allowOther: true,
      options: [option("d1", "저녁", "1일차"), option("d2", "아침", "2일차"), option("old", "옛 보기", null, true)],
    },
  }),
  column("age", "나이", "NUMBER", { position: 8, config: { unit: "세" } }),
  column("arrive", "도착일", "DATE", { position: 9 }),
  column("consent", "동의", "YES_NO", { position: 10, config: { style: "CONSENT" } }),
  column("memo", "메모", "LONG_TEXT", { position: 11, hidden: true }),
];

function row(id: string, answers: Record<string, Record<string, unknown>>, extra: Partial<TableRow> = {}): TableRow {
  return {
    applicationId: id,
    participantId: `p${id}`,
    submittedAt: `2026-12-1${id}T03:00:00Z`,
    answers,
    group: null,
    checkedInAt: null,
    slotIds: null,
    operation: EMPTY_OPERATION,
    revision: 1,
    revisedBy: null,
    seenRevision: 0,
    addedByOperator: false,
    room: null,
    lodging: null,
    arrival: null,
    ...extra,
  };
}

const ROWS: TableRow[] = [
  row("1", {
    name: { text: "김하나" },
    phone: { text: "010-1111-2222" },
    cohort: { text: "94" },
    gender: { optionId: "f" },
    middle: { text: "청년2부" },
    cell: { text: "소망셀" },
    attendance: { optionId: "full" },
    meals: { optionIds: ["d1", "d2"] },
    age: { number: 32 },
    arrive: { date: "2027-01-22" },
    consent: { value: true },
  }, { group: { groupId: "g2", name: "2조", leader: true }, checkedInAt: "2027-01-22T01:00:00Z" }),
  row("2", {
    name: { text: "박둘" },
    phone: { text: "010-3333-4444" },
    cohort: { text: "95" },
    gender: { optionId: "m" },
    middle: { text: "청년2부" },
    attendance: { optionId: "partial" },
    meals: { optionIds: ["d1"], other: "간식" },
    age: { number: 29 },
    arrive: { date: "2027-01-23" },
    consent: { value: false },
  }),
  row("3", {
    name: { text: "이셋" },
    phone: { text: "010-5555-6666" },
    cohort: { text: "94" },
    gender: { optionId: "m" },
    attendance: { optionId: "full" },
    memo: { text: "늦게 도착" },
  }, { group: { groupId: "g1", name: "1조", leader: false } }),
];

const TABLE: ApplicationTable = {
  formId: "form",
  contactVisible: true,
  groupVisible: true,
  columns: COLUMNS,
  rows: ROWS,
  slots: null,
  withdrawn: [],
    waiting: [],
  roomPublishedAt: null,
};
const COLS = buildColumns(TABLE);
const col = (id: string): ColumnDef => COLS.find((item) => item.id === id)!;
const names = (rows: TableRow[]) => rows.map((item) => item.answers.name.text);

describe("columns", () => {
  it("puts the design's columns first and every other question after, shown unless a consent or removed", () => {
    expect(COLS.map((item) => item.label)).toEqual([
      "참가자",
      "중그룹",
      "셀",
      "연락처",
      "현재 상태",
      "조 배정",
      "방",
      "참석 범위",
      "또래",
      "성별",
      "식사",
      "나이",
      "도착일",
      "동의",
      "메모 (숨김)",
      "운영 메모",
      "수정됨 표시",
      "제출 시각",
    ]);
    expect(visibleColumns(COLS, null).map((item) => item.id)).toEqual([
      "person",
      "middle",
      "cell",
      "phone",
      "status",
      "group",
      "attendance",
      "cohort",
      "gender",
      "meals",
      "age",
      "arrive",
    ]);
  });

  it("shows a listed middle group by its label, 새가족 (등반X) included", () => {
    const middle = column("middle", "중그룹", "DROPDOWN", {
      presetKey: "MIDDLE_GROUP",
      config: { options: [option("opt_mg_1", "1중그룹"), option("opt_newcomer", "처음 왔어요")] },
    });
    const affiliation = buildColumns({ ...TABLE, columns: [middle] }).find((item) => item.id === "middle")!;
    expect(affiliation.text(row("a", { middle: { optionId: "opt_newcomer" } }))).toBe("처음 왔어요");
    expect(affiliation.text(row("b", { middle: { optionId: "opt_mg_1" } }))).toBe("1중그룹");
    expect(affiliation.text(row("c", {}))).toBe("");
  });

  it("names a person as 또래 then 이름, joins 소속, and shows group, arrival and options as text", () => {
    expect(col("person").text(ROWS[0])).toBe("94 김하나");
    expect(col("middle").text(ROWS[0])).toBe("청년2부");
    expect(col("cell").text(ROWS[0])).toBe("소망셀");
    expect(col("cell").text(ROWS[1])).toBe("");
    expect(col("group").text(ROWS[0])).toBe("2조 · 조장");
    expect(col("middle").affiliation && col("cell").affiliation).toBe(true);
    expect(col("group").text(ROWS[1])).toBe("미배정");
    expect(col("status").text(ROWS[0])).toBe("도착");
    expect(col("meals").text(ROWS[1])).toBe("1일차 저녁, 기타: 간식");
    expect(col("consent").text(ROWS[0])).toBe("동의함");
    expect(col("age").text(ROWS[0])).toBe("32 세");
    expect(col("memo").text(ROWS[0])).toBe("");
  });

  it("leaves out phone and group columns when the server did not send them", () => {
    const limited = buildColumns({
      ...TABLE,
      contactVisible: false,
      groupVisible: false,
      columns: COLUMNS.filter((item) => !item.contact),
    });
    expect(limited.map((item) => item.id)).not.toContain("phone");
    expect(limited.map((item) => item.id)).not.toContain("group");
  });

  it("hides and shows columns by id in the chosen order, keeping 참가자 first", () => {
    expect(visibleColumns(COLS, ["meals", "age"]).map((item) => item.id)).toEqual(["person", "meals", "age"]);
    expect(visibleColumns(COLS, ["age", "person", "meals", "gone"]).map((item) => item.id)).toEqual(["person", "age", "meals"]);
  });
});

describe("filters", () => {
  it("keeps only rows that match every column, and any chosen option within one", () => {
    const rows = applyFilters(
      ROWS,
      COLS,
      {
        gender: { kind: "in", keys: ["m", "f"] },
        attendance: { kind: "in", keys: ["full"] },
      },
      "",
      "phone",
    );
    expect(names(rows)).toEqual(["김하나", "이셋"]);
    const both = applyFilters(
      ROWS,
      COLS,
      { gender: { kind: "in", keys: ["m"] }, attendance: { kind: "in", keys: ["full"] } },
      "",
      "phone",
    );
    expect(names(both)).toEqual(["이셋"]);
  });

  it("matches 응답 없음 for a missing answer, including a question hidden by its condition", () => {
    expect(names(applyFilters(ROWS, COLS, { meals: { kind: "in", keys: [NONE] } }, "", null))).toEqual(["이셋"]);
    expect(names(applyFilters(ROWS, COLS, { meals: { kind: "in", keys: [NONE, OTHER] } }, "", null))).toEqual([
      "박둘",
      "이셋",
    ]);
    expect(names(applyFilters(ROWS, COLS, { group: { kind: "in", keys: [NONE] } }, "", null))).toEqual(["박둘"]);
  });

  it("counts a multiple-choice answer under each chosen option", () => {
    expect(names(applyFilters(ROWS, COLS, { meals: { kind: "in", keys: ["d2"] } }, "", null))).toEqual(["김하나"]);
    expect(names(applyFilters(ROWS, COLS, { meals: { kind: "in", keys: ["d1"] } }, "", null))).toEqual(["김하나", "박둘"]);
  });

  it("filters text by contains, numbers and dates by range", () => {
    expect(names(applyFilters(ROWS, COLS, { memo: { kind: "text", query: "늦게" } }, "", null))).toEqual(["이셋"]);
    expect(names(applyFilters(ROWS, COLS, { age: { kind: "range", min: "30", max: "" } }, "", null))).toEqual(["김하나"]);
    expect(names(applyFilters(ROWS, COLS, { arrive: { kind: "range", min: "2027-01-23", max: "2027-01-31" } }, "", null))).toEqual([
      "박둘",
    ]);
  });

  it("searches name, 또래, 소속, and phone digits only with the phone column", () => {
    expect(names(applyFilters(ROWS, COLS, {}, "하나", "phone"))).toEqual(["김하나"]);
    expect(names(applyFilters(ROWS, COLS, {}, "소망", "phone"))).toEqual(["김하나"]);
    expect(names(applyFilters(ROWS, COLS, {}, "6666", "phone"))).toEqual(["이셋"]);
    expect(names(applyFilters(ROWS, COLS, {}, "6666", null))).toEqual([]);
  });
});

describe("가는 편 / 오는 편", () => {
  const way = (id: string, preset: string, position: number) =>
    column(id, id, "SINGLE_CHOICE", {
      presetKey: preset,
      position,
      config: {
        options: [option("opt_shuttle", "셔틀"), option("opt_car", "자차"), option("opt_public", "대중교통")],
      },
    });
  const shuttle = column("shuttleIn", "셔틀 회차", "MULTI_CHOICE", {
    presetKey: "SHUTTLE_IN",
    position: 12,
    config: { options: [option("opt_s1", "금 집회 후"), option("opt_s2", "금 저녁 후")] },
  });
  const table = { ...TABLE, columns: [...COLUMNS, way("in", "TRANSPORT_IN", 10), way("out", "TRANSPORT_OUT", 11), shuttle] };
  const cols = buildColumns(table);
  const find = (id: string) => cols.find((item) => item.id === id)!;

  it("reads both columns from the preset questions, once, and shows them by default", () => {
    expect(cols.filter((item) => item.label === "가는 편" || item.label === "오는 편").map((item) => item.defaultVisible)).toEqual([true, true]);
    expect(cols.map((item) => item.id).filter((id) => id === "in" || id === "out")).toEqual([]);
  });

  it("adds the shuttle rounds, and a driver comes back the way they went", () => {
    const shuttleRow = row("s", { in: { optionId: "opt_shuttle" }, shuttleIn: { optionIds: ["opt_s1"] }, out: { optionId: "opt_public" } });
    expect(find("transportIn").text(shuttleRow)).toBe("셔틀 · 금 집회 후");
    expect(find("transportOut").text(shuttleRow)).toBe("대중교통");
    const driver = row("d", { in: { optionId: "opt_car" } });
    expect(find("transportOut").text(driver)).toBe("자차");
    expect(find("transportOut").buckets(driver)).toEqual(["opt_car"]);
    expect(find("transportIn").text(row("n", {}))).toBe("");
    expect(find("transportIn").buckets(row("n", {}))).toEqual([]);
  });
});

describe("sorting", () => {
  it("sorts by one column and keeps empty values last either way", () => {
    expect(names(sortRows(ROWS, COLS, [{ id: "age", dir: "asc" }]))).toEqual(["박둘", "김하나", "이셋"]);
    expect(names(sortRows(ROWS, COLS, [{ id: "age", dir: "desc" }]))).toEqual(["김하나", "박둘", "이셋"]);
  });

  it("breaks ties with the next key, and options sort in form order", () => {
    expect(
      names(
        sortRows(ROWS, COLS, [
          { id: "attendance", dir: "asc" },
          { id: "person", dir: "desc" },
        ]),
      ),
    ).toEqual(["이셋", "김하나", "박둘"]);
  });

  it("orders 또래 by birth year (98, 99, 00) in the person and 또래 columns and their buckets", () => {
    const rows = [
      row("4", { name: { text: "가" }, cohort: { text: "00" } }),
      row("5", { name: { text: "나" }, cohort: { text: "99" } }),
      row("6", { name: { text: "다" } }),
      row("7", { name: { text: "라" }, cohort: { text: "98" } }),
    ];
    expect(names(sortRows(rows, COLS, [{ id: "person", dir: "asc" }]))).toEqual(["라", "나", "가", "다"]);
    expect(names(sortRows(rows, COLS, [{ id: "cohort", dir: "asc" }]))).toEqual(["라", "나", "가", "다"]);
    const cohort = COLS.find((item) => item.id === "cohort")!;
    expect(bucketsOf(cohort, rows).map((bucket) => bucket.label)).toEqual(["98", "99", "00", "응답 없음"]);
  });

  it("cycles a header ascending, descending, off, and adds keys with shift", () => {
    expect(toggleSort([], "age", false)).toEqual([{ id: "age", dir: "asc" }]);
    expect(toggleSort([{ id: "age", dir: "asc" }], "age", false)).toEqual([{ id: "age", dir: "desc" }]);
    expect(toggleSort([{ id: "age", dir: "desc" }], "age", false)).toEqual([]);
    expect(toggleSort([{ id: "age", dir: "asc" }], "person", true)).toEqual([
      { id: "age", dir: "asc" },
      { id: "person", dir: "asc" },
    ]);
    expect(toggleSort([{ id: "age", dir: "asc" }], "person", false)).toEqual([{ id: "person", dir: "asc" }]);
  });
});

describe("counting", () => {
  it("counts people per option with 응답 없음 last", () => {
    expect(countBy(ROWS, col("gender")).map((item) => [item.label, item.count])).toEqual([
      ["남", 2],
      ["여", 1],
      ["응답 없음", 0],
    ]);
  });

  it("counts a multiple-choice answer once per chosen option, hidden options marked", () => {
    expect(countBy(ROWS, col("meals")).map((item) => [item.label, item.count])).toEqual([
      ["1일차 저녁", 2],
      ["2일차 아침", 1],
      ["옛 보기 (숨김)", 0],
      ["기타", 1],
      ["응답 없음", 1],
    ]);
  });

  it("counts a text column by its distinct answers, like 또래", () => {
    expect(countBy(ROWS, col("cohort")).map((item) => [item.label, item.count])).toEqual([
      ["94", 2],
      ["95", 1],
      ["응답 없음", 0],
    ]);
  });

  it("crosses two columns with row and column totals", () => {
    const cross = crossCount(ROWS, col("gender"), col("cohort"));
    expect(cross.rows.map((item) => item.label)).toEqual(["남", "여", "응답 없음"]);
    expect(cross.columns.map((item) => item.label)).toEqual(["94", "95", "응답 없음"]);
    expect(cross.cells.m).toEqual({ "94": 1, "95": 1 });
    expect(cross.cells.f).toEqual({ "94": 1 });
    expect(cross.rowTotals).toEqual({ m: 2, f: 1 });
    expect(cross.columnTotals).toEqual({ "94": 2, "95": 1 });
  });

  it("crosses a multiple-choice column per option", () => {
    const cross = crossCount(ROWS, col("meals"), col("gender"));
    expect(cross.cells.d1).toEqual({ f: 1, m: 1 });
    expect(cross.cells[NONE]).toEqual({ m: 1 });
  });

  it("summarizes numbers and answered counts for the filtered rows", () => {
    expect(summarize(ROWS, col("age"))).toBe("합 61 · 평균 30.5 · 최소 29 · 최대 32");
    expect(summarize(ROWS, col("meals"))).toBe("응답 2 · 고유 3");
    expect(summarize(ROWS, col("cohort"))).toBe("응답 3 · 고유 2");
    expect(summarize(ROWS, col("person"))).toBe("3명");
    expect(summarize(ROWS, col("group"))).toBe("배정 2 · 2개 조");
    expect(summarize(ROWS, col("status"))).toBe("미도착 2 · 도착 1");
  });
});

describe("grouping and copying", () => {
  it("groups rows in option order, a multiple choice under each option, 응답 없음 last", () => {
    const groups = groupRows(ROWS, col("meals"));
    expect(groups.map((group) => [group.label, group.rows.length])).toEqual([
      ["1일차 저녁", 2],
      ["2일차 아침", 1],
      ["기타", 1],
      ["응답 없음", 1],
    ]);
    expect(groupRows(ROWS, col("group")).map((group) => [group.label, names(group.rows)])).toEqual([
      ["1조", ["이셋"]],
      ["2조", ["김하나"]],
      ["미배정", ["박둘"]],
    ]);
  });

  it("copies a range as tab-separated text of what is on screen", () => {
    expect(copyText(ROWS.slice(0, 2), [col("person"), col("phone"), col("meals")])).toBe(
      "94 김하나\t010-1111-2222\t1일차 저녁, 2일차 아침\n95 박둘\t010-3333-4444\t1일차 저녁, 기타: 간식",
    );
    const withBreak = { ...ROWS[2], answers: { ...ROWS[2].answers, memo: { text: "줄\n바꿈\t탭" } } };
    expect(copyText([withBreak], [col("memo")])).toBe("줄 바꿈 탭");
  });

  it("copies nothing of a phone column the reader was not sent", () => {
    const limited = buildColumns({ ...TABLE, contactVisible: false, columns: COLUMNS.filter((item) => !item.contact) });
    const shown = visibleColumns(limited, null);
    expect(copyText(ROWS, shown)).not.toMatch(/010-/);
  });
});

describe("address", () => {
  it("round-trips choices, ranges, sorts, columns and counting axes", () => {
    const view = {
      filters: {
        gender: { kind: "in" as const, keys: ["m", NONE] },
        age: { kind: "range" as const, min: "20", max: "" },
      },
      sorts: [
        { id: "age", dir: "desc" as const },
        { id: "person", dir: "asc" as const },
        { id: "c:pay", dir: "desc" as const },
      ],
      visible: ["meals"],
      tab: "count" as const,
      countA: "gender",
      countB: "cohort",
      widths: { person: 220, age: 96, "c:pay": 240 },
      heights: { "p:a1": 80, "o:b2": 120 },
      density: "compact" as const,
      groupBy: "gender",
      hidden: ["c:pay"],
      freeze: { cols: 2, rows: 1 },
    };
    expect(readView(new URLSearchParams(writeView(view).toString()))).toEqual(view);
  });

  it("never writes a text search to the address", () => {
    const params = writeView({
      filters: { memo: { kind: "text", query: "김하나 전화" } },
      sorts: [],
      visible: null,
      tab: "list",
      countA: null,
      countB: null,
      widths: {},
      heights: {},
      density: "comfortable",
      groupBy: null,
      hidden: [],
      freeze: { cols: 1, rows: 0 },
    });
    expect(params.toString()).toBe("");
  });
});

describe("참석 일정 (DEC-074)", () => {
  const slot = (slotId: string, dayLabel: string, label: string, sortOrder: number) => ({
    slotId,
    day: Number(slotId[5]),
    date: "",
    dayLabel,
    meal: "",
    label,
    sortOrder,
  });
  const SLOTS = [
    slot("opt_d1_dinner", "1월 22일 (금)", "저녁", 0),
    slot("opt_d1_worship", "1월 22일 (금)", "집회", 1),
    slot("opt_d2_breakfast", "1월 23일 (토)", "아침", 2),
    slot("opt_d2_lunch", "1월 23일 (토)", "점심", 3),
    slot("opt_d2_worship", "1월 23일 (토)", "집회", 4),
  ];

  it("sums up runs of slots, and null as 모름", () => {
    expect(slotSummary(SLOTS, ["opt_d1_dinner", "opt_d1_worship", "opt_d2_breakfast", "opt_d2_lunch"])).toBe("금 저녁 ~ 토 점심");
    expect(slotSummary(SLOTS, ["opt_d1_worship", "opt_d2_worship"])).toBe("금 집회, 토 집회");
    expect(slotSummary(SLOTS, ["opt_d2_lunch"])).toBe("토 점심");
    expect(slotSummary(SLOTS, null)).toBe("모름");
  });

  it("is a column to filter and count by slot", () => {
    const table: ApplicationTable = {
      ...TABLE,
      slots: SLOTS,
      rows: [
        row("1", { name: { text: "김하나" } }, { slotIds: SLOTS.map((item) => item.slotId) }),
        row("2", { name: { text: "박둘" } }, { slotIds: ["opt_d2_lunch"] }),
        row("3", { name: { text: "이셋" } }, { slotIds: null }),
      ],
    };
    const column = buildColumns(table).find((item) => item.id === "slots")!;
    expect(column.label).toBe("참석 일정");
    expect(column.defaultVisible).toBe(true);
    expect(table.rows.map(column.text)).toEqual(["금 저녁 ~ 토 집회", "토 점심", "모름"]);
    expect(bucketsOf(column, table.rows).map((bucket) => bucket.label)).toEqual([
      "1월 22일 (금) 저녁",
      "1월 22일 (금) 집회",
      "1월 23일 (토) 아침",
      "1월 23일 (토) 점심",
      "1월 23일 (토) 집회",
      "모름",
    ]);
    expect(table.rows.map((item) => column.buckets(item).includes("opt_d2_lunch"))).toEqual([true, true, false]);
  });
});

describe("운영 메모 column (#337)", () => {
  const withMemo = [
    row("1", { name: { text: "김하나" } }, { operation: { memo: "토 저녁\n외출", version: 1, updatedAt: null, updatedByDisplayName: "운영" } }),
    row("2", { name: { text: "박둘" } }),
  ];
  const memo = buildColumns({ ...TABLE, rows: withMemo }).find((item) => item.id === MEMO)!;

  it("is off by default, filters 메모 있음/없음 and counts", () => {
    expect(memo.defaultVisible).toBe(false);
    expect(names(applyFilters(withMemo, [memo], { [MEMO]: { kind: "in", keys: [HAS_MEMO] } }, "", null))).toEqual(["김하나"]);
    expect(names(applyFilters(withMemo, [memo], { [MEMO]: { kind: "in", keys: [NONE] } }, "", null))).toEqual(["박둘"]);
    expect(countBy(withMemo, memo).map((item) => [item.label, item.count])).toEqual([
      ["메모 있음", 1],
      ["메모 없음", 1],
    ]);
    expect(summarize(withMemo, memo)).toBe("메모 1");
  });

  it("is found by the top search and keeps memo words out of the address", () => {
    const columns = buildColumns({ ...TABLE, rows: withMemo });
    expect(names(applyFilters(withMemo, columns, {}, "외출", null))).toEqual(["김하나"]);
    const params = writeView({ ...EMPTY_VIEW, filters: { [MEMO]: { kind: "text", query: "외출" } } });
    expect(params.toString()).toBe("");
  });

  it("copies on one line", () => {
    expect(copyText([withMemo[0]], [memo])).toBe("토 저녁 외출");
  });
});

describe("현재 상태 in the 현장 운영 words (DEC-091 Follow-up 3)", () => {
  const coming: TableRow = { ...ROWS[1], arrival: { status: "COMING", slot: null } };
  const late: TableRow = { ...ROWS[2], arrival: { status: "OVERDUE", slot: null } };
  const rows = [ROWS[0], coming, late];

  it("says 도착, 도착 예정 and 미도착 by the server's arrival, and counts them in that order", () => {
    expect(rows.map((item) => col("status").text(item))).toEqual(["도착", "도착 예정", "미도착"]);
    expect(rows.map((item) => col("status").buckets(item))).toEqual([["arrived"], ["expected"], ["absent"]]);
    expect(summarize(rows, col("status"))).toBe("미도착 1 · 도착 예정 1 · 도착 1");
    expect(summarize([ROWS[0], late], col("status"))).toBe("미도착 1 · 도착 1");
  });

  it("lets a formula count the words", () => {
    const refs = rows.map((item, index) => ({ kind: "participant" as const, key: participantKey(item), row: item, number: index + 1 }));
    const doc = {
      ...EMPTY_DOC,
      rows: [{ id: "sum" }],
      cells: {
        "r:sum|person": { v: '=COUNTIF([[status]]:[[status]],"도착")&"/"&COUNTIF([[status]]:[[status]],"미도착")&"/"&COUNTIF([[status]]:[[status]],"도착 예정")' },
      },
    };
    const book = new Workbook(doc, COLS, ["person", "status"], [...refs, { kind: "operator", key: "r:sum", id: "sum", number: 4 }]);
    expect(book.display("r:sum", "person")).toBe("1/1/1");
  });
});

describe("직접 추가 표시 (#699)", () => {
  it("stays after the operator edits an added participant", () => {
    expect(isAdded(row("1", {}, { revision: 1, revisedBy: "OPERATOR", addedByOperator: true }))).toBe(true);
    expect(isAdded(row("2", {}, { revision: 2, revisedBy: "OPERATOR", addedByOperator: true }))).toBe(true);
    expect(isAdded(row("3", {}, { revision: 3, revisedBy: "PARTICIPANT", addedByOperator: true }))).toBe(true);
  });

  it("is not set for someone who applied or was only edited by an operator", () => {
    expect(isAdded(row("4", {}))).toBe(false);
    expect(isAdded(row("5", {}, { revision: 2, revisedBy: "OPERATOR" }))).toBe(false);
  });
});

describe("수정됨 per operator (#844)", () => {
  it("shows an edit until this operator opens it, and again after the next edit", () => {
    expect(isEdited(row("1", {}, { revision: 1 }))).toBe(false);
    expect(isEdited(row("2", {}, { revision: 2 }))).toBe(true);
    expect(isEdited(row("3", {}, { revision: 2, seenRevision: 2 }))).toBe(false);
    expect(editedText(row("3", {}, { revision: 2, seenRevision: 2 }))).toBe("");
    expect(isEdited(row("4", {}, { revision: 3, seenRevision: 2 }))).toBe(true);
    // Opened at revision 1 and edited since.
    expect(isEdited(row("5", {}, { revision: 2, seenRevision: 1 }))).toBe(true);
  });

  it("filters, counts and sorts by the same rule", () => {
    const rows = [
      row("1", {}, { revision: 3, seenRevision: 3 }),
      row("2", {}, { revision: 2 }),
      row("3", {}, { revision: 1 }),
    ];
    const edited = buildColumns({ ...TABLE, rows }).find((column) => column.id === EDITED)!;
    expect(rows.map((item) => edited.buckets(item))).toEqual([[], [EDITED_KEY], []]);
    expect(rows.map((item) => edited.sortValue(item))).toEqual([0, 2, 0]);
  });
});
