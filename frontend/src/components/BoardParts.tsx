import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { Notice } from "./boardText";
import { ANY } from "./groupBoardView";
import { CloseIcon } from "./Icon";
import { Select, type SelectOption } from "./Select";
import { sentenceLines } from "./sentenceLines";

/**
 * 조 편성·숙소·차량 편성판이 함께 쓰는 화면 부품(#1147). 세 화면에 글자까지 같게(또는 이름 하나만 다르게) 복사돼 있던 것만
 * 모았다. 카드·공개 확인 창처럼 화면마다 실제로 다른 것은 각 화면에 둔다.
 */

/** 머리 줄: 행사 맥락 한 줄, 배정 칩, 공개 버튼. `label`은 영역 이름("편성 현황" 등)이다. */
export function PageHead({
  label,
  slot,
  context,
  chip,
  primary,
}: {
  label: string;
  /** 공개 버튼 칸의 `data-slot`. 조 편성만 단다. */
  slot?: string;
  context: string;
  chip: ReactNode;
  primary: ReactNode;
}) {
  return (
    <section className="event-groups__head" aria-label={label}>
      <div className="event-groups__head-text">
        {context ? <p className="event-groups__context">{context}</p> : null}
      </div>
      <div className="event-groups__head-actions">
        {chip}
        <div className="event-groups__primary-slot" data-slot={slot}>
          {primary}
        </div>
      </div>
    </section>
  );
}

export function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="event-groups__field">
      <span className="event-groups__field-label">{label}</span>
      <Select className="event-groups__select" value={value} options={options} onChange={onChange} />
    </label>
  );
}

/** 신청서 답으로 거르기: 맨 앞 "전체"(조·숙소의 ANY, 빈 값)와 답마다 "답 (인원)". */
export function AnswerSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string) => void;
}) {
  return (
    <FilterSelect
      label={label}
      value={value}
      options={[{ value: ANY, label: "전체" }, ...options.map((option) => ({ value: option.value, label: `${option.label} (${option.count})` }))]}
      onChange={onChange}
    />
  );
}

/** 저장 결과 알림. 흐름 밖(화면 아래)에 띄워 판이 밀리지 않는다. `raised`면 고른 사람 막대 위로 올린다. */
export function NoticeToast({ notice, raised, onClose }: { notice: Notice | null; raised: boolean; onClose: () => void }) {
  return (
    <div className={`event-groups__toast-dock${raised ? " event-groups__toast-dock--raised" : ""}`} aria-live="polite">
      {notice ? (
        <p
          className={`event-groups__notice event-groups__notice--${notice.tone} event-groups__toast`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          <span>{sentenceLines(notice.text)}</span>
          <button type="button" className="event-groups__toast-close" aria-label="알림 닫기" onClick={onClose}>
            <CloseIcon size={16} />
          </button>
        </p>
      ) : null}
    </div>
  );
}

/** 끌어서 옮기는 손잡이. `hint`는 title 뒤에 붙는 안내, `onKeyDown`은 키보드로 순서를 바꾸는 조 카드만 쓴다. */
export function Grip({
  label,
  hint,
  onStart,
  onKeyDown,
}: {
  label: string;
  hint?: string;
  onStart: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown?: (key: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className="event-groups__grip"
      aria-label={label}
      title={hint ? `${label} · ${hint}` : label}
      onPointerDown={(event) => {
        event.stopPropagation();
        onStart(event);
      }}
      onClick={(click) => click.preventDefault()}
      onKeyDown={onKeyDown}
    >
      <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" focusable="false">
        {[3, 8, 13].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.5" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.5" />])}
      </svg>
    </button>
  );
}
