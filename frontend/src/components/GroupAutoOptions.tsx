import { useId, useState } from "react";
import type { AutoOptions } from "../api/groups";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { Select, type SelectOption } from "./Select";
import "./GroupAutoOptions.css";

const YEARS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const LEADER_OPTIONS: SelectOption[] = [
  { value: "OFF", label: "끄기" },
  { value: "YOUNGER", label: "조장보다 어린 사람만" },
  ...YEARS.map((years) => ({
    value: `UP_TO:${years}`,
    label: years === 0 ? "조장과 같은 해까지" : `조장보다 ${years}살 많은 것까지`,
  })),
];

const SPAN_OPTIONS: SelectOption[] = [
  { value: "OFF", label: "끄기" },
  ...YEARS.map((years) => ({ value: String(years), label: years === 0 ? "같은 또래만" : `${years}살 이내` })),
];

function leaderValue(options: AutoOptions): string {
  return options.leaderAge === "UP_TO" ? `UP_TO:${options.leaderAgeYears ?? 0}` : options.leaderAge;
}

function withLeader(options: AutoOptions, value: string): AutoOptions {
  if (value.startsWith("UP_TO:")) return { ...options, leaderAge: "UP_TO", leaderAgeYears: Number(value.slice(6)) };
  return { ...options, leaderAge: value === "YOUNGER" ? "YOUNGER" : "OFF", leaderAgeYears: null };
}

/**
 * 자동 편성 options (DEC-126), opened by the 자동 편성 button. It starts from the event's saved options (the board's
 * `autoOptions`), so every operator sees the same values; running saves what was chosen. 또래 rules count from the
 * group leader only, and people without a known 또래 are not held to them.
 */
export function GroupAutoOptionsDialog({
  initial,
  busy,
  onCancel,
  onRun,
}: {
  initial: AutoOptions;
  busy: boolean;
  onCancel: () => void;
  onRun: (options: AutoOptions) => void;
}) {
  const [options, setOptions] = useState<AutoOptions>(initial);
  const id = useId();
  return (
    <ConfirmDialog
      title="자동 편성"
      onClose={onCancel}
      dismiss="취소"
      dismissDisabled={busy}
      actions={
        <DialogAction variant="primary" loading={busy} onClick={() => onRun(options)}>
          편성하기
        </DialogAction>
      }
    >
      <div className="group-auto-options">
        <div className="group-auto-options__row">
          <span className="group-auto-options__label" id={`${id}-gender`}>
            성비
          </span>
          <div className="group-auto-options__choices" role="radiogroup" aria-labelledby={`${id}-gender`}>
            <label className="group-auto-options__choice">
              <input
                type="radio"
                name={`${id}-gender`}
                checked={options.gender === "MIX"}
                onChange={() => setOptions({ ...options, gender: "MIX" })}
              />
              남녀 섞기
            </label>
            <label className="group-auto-options__choice">
              <input
                type="radio"
                name={`${id}-gender`}
                checked={options.gender === "SEPARATE"}
                onChange={() => setOptions({ ...options, gender: "SEPARATE" })}
              />
              안 섞기
            </label>
          </div>
        </div>
        <div className="group-auto-options__row">
          <span className="group-auto-options__label" id={`${id}-leader`}>
            조장 기준 나이
          </span>
          <Select
            className="group-auto-options__select"
            aria-labelledby={`${id}-leader`}
            value={leaderValue(options)}
            options={LEADER_OPTIONS}
            onChange={(value) => setOptions(withLeader(options, value))}
          />
        </div>
        <div className="group-auto-options__row">
          <span className="group-auto-options__label" id={`${id}-span`}>
            조원 나이 폭
          </span>
          <Select
            className="group-auto-options__select"
            aria-labelledby={`${id}-span`}
            value={options.ageSpanYears === null ? "OFF" : String(options.ageSpanYears)}
            options={SPAN_OPTIONS}
            onChange={(value) => setOptions({ ...options, ageSpanYears: value === "OFF" ? null : Number(value) })}
          />
        </div>
      </div>
    </ConfirmDialog>
  );
}
