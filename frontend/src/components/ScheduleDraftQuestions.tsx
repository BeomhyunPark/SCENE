import { useState } from "react";
import type { EventDetail } from "../api/events";
import type { ScheduleDay } from "../api/schedule";
import { Button } from "./Button";
import { ChoiceChips } from "./ChoiceChips";
import { useWords } from "./eventWordsContext";
import { isLocalTime } from "./eventTimeZone";
import { commonItems, INCLUDE_LENGTH_MAX, INCLUDE_MAX, PACES, timeQuestions, type AnswerForm } from "./scheduleDraftAnswers";
import "./ChoiceChips.css";
import "./ScheduleDraftQuestions.css";

/** The questions of "새로 짜기", answered by tapping. None has to be answered. */
export function ScheduleDraftQuestions({
  event,
  days,
  value,
  onChange,
  disabled,
}: {
  event: EventDetail;
  days: ScheduleDay[];
  value: AnswerForm;
  onChange: (next: AnswerForm) => void;
  disabled: boolean;
}) {
  const words = useWords();
  const [typing, setTyping] = useState<string | null>(null);
  const common = commonItems(event, words, days.length);
  const items = [...common, ...value.own.filter((item) => !common.includes(item))];

  function toggle(item: string) {
    const on = value.include.includes(item);
    onChange({ ...value, include: on ? value.include.filter((entry) => entry !== item) : [...value.include, item] });
  }

  function addOwn() {
    const item = (typing ?? "").trim().replace(/\s+/g, " ");
    setTyping(null);
    if (!item) return;
    onChange({
      ...value,
      own: items.includes(item) ? value.own : [...value.own, item],
      include: value.include.includes(item) ? value.include : [...value.include, item],
    });
  }

  return (
    <fieldset className="draft-questions" disabled={disabled}>
      <legend className="event-groups__visually-hidden">일정에 넣을 것</legend>
      <div className="draft-questions__group" role="group" aria-label={isLocalTime(event.timeZone) ? "비행기 시간" : "시간"}>
        <span className="event-schedule__label">{isLocalTime(event.timeZone) ? "비행기 시간" : "시간"}</span>
        <div className="draft-questions__times">
          {timeQuestions(event, days, value).map((question) => (
            <label key={question.key} className={`draft-questions__time${question.clock ? " draft-questions__time--flight" : ""}`}>
              <span className="draft-questions__name">{question.label}</span>
              {question.clock ? <span className="draft-questions__clock">{question.clock}</span> : null}
              <input
                className="event-schedule__input draft-questions__input"
                type="time"
                aria-label={question.clock ? `${question.label} ${question.clock}` : question.label}
                value={value[question.key]}
                onChange={(change) => onChange({ ...value, [question.key]: change.target.value })}
              />
              {question.other ? (
                <span className="draft-questions__clock draft-questions__clock--other" aria-live="polite">
                  {question.other.label} {question.other.time ?? "--:--"}
                </span>
              ) : null}
            </label>
          ))}
        </div>
      </div>
      <div className="draft-questions__group">
        <span className="event-schedule__label" id="draft-include">
          꼭 넣을 것
        </span>
        <div className="scene-chips" role="group" aria-labelledby="draft-include">
          {items.map((item) => (
            <button
              key={item}
              type="button"
              className="scene-chips__chip scene-press scene-press--chip"
              aria-pressed={value.include.includes(item)}
              disabled={!value.include.includes(item) && value.include.length >= INCLUDE_MAX}
              onClick={() => toggle(item)}
            >
              <span className="draft-questions__item">{item}</span>
            </button>
          ))}
          {typing === null ? (
            <button type="button" className="scene-chips__chip scene-press scene-press--chip" disabled={value.include.length >= INCLUDE_MAX} onClick={() => setTyping("")}>
              + 직접 추가
            </button>
          ) : (
            <span className="draft-questions__own">
              <input
                className="event-schedule__input"
                aria-label="직접 추가할 일정"
                autoFocus
                maxLength={INCLUDE_LENGTH_MAX}
                value={typing}
                onChange={(change) => setTyping(change.target.value)}
                onKeyDown={(key) => {
                  if (key.nativeEvent.isComposing) return;
                  if (key.key === "Enter") {
                    key.preventDefault();
                    addOwn();
                  }
                  if (key.key === "Escape") setTyping(null);
                }}
              />
              <Button type="button" variant="secondary" size={40} onClick={addOwn}>
                추가
              </Button>
            </span>
          )}
        </div>
      </div>
      <div className="draft-questions__group">
        <span className="event-schedule__label" id="draft-pace">
          하루 일정
        </span>
        <ChoiceChips aria-labelledby="draft-pace" options={PACES} value={value.pace} onChange={(pace) => onChange({ ...value, pace })} />
      </div>
    </fieldset>
  );
}
