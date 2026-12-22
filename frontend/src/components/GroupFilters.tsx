import { ANY, EMPTY_FILTERS, filterOptions, type AskedFilters, type AssignmentFilter, type GroupFilters } from "./groupBoardView";
import { AnswerSelect, FilterSelect } from "./BoardParts";
import { Button } from "./Button";
import { useSay, useWords } from "./eventWordsContext";
import { nameSearchExample } from "../api/eventWords";

export function Filters({
  filters,
  options,
  onChange,
  asked = { middleGroup: true, cell: true, newcomer: true },
}: {
  asked?: AskedFilters;
  filters: GroupFilters;
  options: ReturnType<typeof filterOptions>;
  onChange: (filters: GroupFilters) => void;
}) {
  const t = useSay();
  const words = useWords();
  const set = (patch: Partial<GroupFilters>) => onChange({ ...filters, ...patch });
  const active =
    filters.q.trim().length > 0 ||
    [filters.gender, filters.cohort, filters.attendance, filters.middleGroup, filters.cell, filters.newcomer].some(
      (value) => value !== ANY,
    ) ||
    filters.assignment !== "unassigned";
  return (
    <div className="event-groups__filters" role="group" aria-label="참가자 거르기">
      <label className="event-groups__field event-groups__field--search">
        <span className="event-groups__field-label">이름 검색</span>
        <input
          className="event-groups__input"
          type="search"
          value={filters.q}
          placeholder={nameSearchExample(words)}
          autoComplete="off"
          onChange={(change) => set({ q: change.target.value })}
        />
      </label>
      <FilterSelect
        label="배정 상태"
        value={filters.assignment}
        options={[
          { value: "unassigned", label: "미배정" },
          { value: "assigned", label: "배정됨" },
          { value: "all", label: "전체" },
        ]}
        onChange={(value) => set({ assignment: value as AssignmentFilter })}
      />
      <AnswerSelect label="성별" value={filters.gender} options={options.gender} onChange={(gender) => set({ gender })} />
      <AnswerSelect label={t`또래`} value={filters.cohort} options={options.cohort} onChange={(cohort) => set({ cohort })} />
      <AnswerSelect
        label="참석 방식"
        value={filters.attendance}
        options={options.attendance}
        onChange={(attendance) => set({ attendance })}
      />
      {asked.middleGroup ? (
        <AnswerSelect
          label={asked.words?.middle ?? "중그룹"}
          value={filters.middleGroup}
          options={options.middleGroup}
          onChange={(middleGroup) => set({ middleGroup })}
        />
      ) : null}
      {asked.cell ? (
        <AnswerSelect label={asked.words?.cell ?? "셀"} value={filters.cell} options={options.cell} onChange={(cell) => set({ cell })} />
      ) : null}
      {asked.newcomer ? (
        <AnswerSelect label="새가족" value={filters.newcomer} options={options.newcomer} onChange={(newcomer) => set({ newcomer })} />
      ) : null}
      {active ? (
        <Button type="button" variant="tertiary" size={40} onClick={() => onChange(EMPTY_FILTERS)}>
          초기화
        </Button>
      ) : null}
    </div>
  );
}
