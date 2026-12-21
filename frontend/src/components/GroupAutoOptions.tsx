import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AutoOptions, GroupBoard } from "../api/groups";
import { SEPARATION_KEY, addSeparation, getSeparations, removeSeparation } from "../api/groupSeparations";
import { addTogether, getTogethers, removeTogether } from "../api/groupTogethers";
import { getMyPermissions } from "../api/operators";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { PairManager, type StoredPair } from "./PairManager";
import { SegmentedControl } from "./SegmentedControl";
import { Switch } from "./Switch";
import "./GroupAutoOptions.css";
import { useSay } from "./eventWordsContext";

const LEADER_MAX = 5;
const SPAN_MAX = 10;

type LeaderMode = AutoOptions["leaderAge"];

/**
 * 자동 편성 window (DEC-126): every choice in one place before the run. It opens with the event's saved options
 * (the board's `autoOptions`), the same for every operator; running saves what was chosen. 꼭 같은 조 pairs are
 * listed and edited here by anyone who may edit the board. 같은 조 피하기 appears only for a holder of
 * GROUP_SEPARATION_MANAGE; for everyone else the section is absent and nothing about it is asked.
 */
export function GroupAutoOptionsDialog({
  eventId,
  board,
  ready,
  busy,
  onCancel,
  onRun,
}: {
  eventId: string;
  board: GroupBoard;
  /** Every group has its leader (DEC-103 §3); until then the window only manages pairs. */
  ready: boolean;
  busy: boolean;
  onCancel: () => void;
  onRun: (options: AutoOptions) => void;
}) {
  const t = useSay();
  const [options, setOptions] = useState<AutoOptions>(board.autoOptions);
  const [open, setOpen] = useState<"together" | "apart" | null>(null);
  const id = useId();
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
    retry: false,
  });
  const holder = permissions.data?.effective.includes(SEPARATION_KEY) === true;
  const togethers = useQuery({
    queryKey: queryKeys.groupTogethers(eventId),
    queryFn: ({ signal }) =>
      getTogethers(eventId, signal).then((items): StoredPair[] => items.map((item) => ({ id: item.togetherId, people: item.people }))),
    retry: false,
  });
  const separations = useQuery({
    queryKey: queryKeys.groupSeparations(eventId),
    queryFn: ({ signal }) =>
      getSeparations(eventId, signal).then((items): StoredPair[] => items.map((item) => ({ id: item.separationId, people: item.people }))),
    enabled: holder,
    retry: false,
  });
  const unassigned = board.participants.filter((person) => person.groupId === null).length;
  const leaderYears = options.leaderAgeYears ?? 0;
  const span = options.ageSpanYears;

  function setLeader(mode: LeaderMode) {
    setOptions({ ...options, leaderAge: mode, leaderAgeYears: mode === "UP_TO" ? leaderYears : null });
  }

  function toggle(section: "together" | "apart") {
    setOpen((current) => (current === section ? null : section));
  }

  return (
    <ConfirmDialog
      title="자동 편성"
      onClose={onCancel}
      dismiss="취소"
      dismissDisabled={busy}
      scroll
      sheet
      actions={
        <DialogAction variant="primary" loading={busy} disabled={!ready} onClick={() => onRun(options)}>
          자동 편성 시작
        </DialogAction>
      }
    >
      <div className="group-auto-options">
        <section className="group-auto-options__section" aria-labelledby={`${id}-gender`}>
          <h3 className="group-auto-options__title" id={`${id}-gender`}>
            성비
          </h3>
          <SegmentedControl
            label="성비"
            value={options.gender}
            options={[
              { value: "MIX", label: "섞기" },
              { value: "SEPARATE", label: "안 섞기" },
            ]}
            onChange={(gender) => setOptions({ ...options, gender })}
          />
        </section>

        <section className="group-auto-options__section" aria-labelledby={`${id}-leader`}>
          <h3 className="group-auto-options__title" id={`${id}-leader`}>
            {t`조장 기준 나이`}
          </h3>
          <SegmentedControl
            label={t`조장 기준 나이`}
            className="group-auto-options__segments"
            value={options.leaderAge}
            options={[
              { value: "OFF", label: "끄기" },
              { value: "YOUNGER", label: t`조장보다 어리게` },
              { value: "UP_TO", label: "N살 위까지" },
            ]}
            onChange={setLeader}
          />
          {options.leaderAge === "UP_TO" ? (
            <Stepper
              label={t`조장보다 많은 나이`}
              value={leaderYears}
              max={LEADER_MAX}
              text={leaderYears === 0 ? t`조장과 같은 해까지` : t`조장보다 ${leaderYears}살 많은 것까지`}
              onChange={(value) => setOptions({ ...options, leaderAgeYears: value })}
            />
          ) : null}
        </section>

        <section className="group-auto-options__section" aria-labelledby={`${id}-span`}>
          <div className="group-auto-options__head">
            <h3 className="group-auto-options__title" id={`${id}-span`}>
              {t`조원 나이 폭`}
            </h3>
            <Switch
              aria-labelledby={`${id}-span`}
              checked={span !== null}
              onChange={(on) => setOptions({ ...options, ageSpanYears: on ? 2 : null })}
            />
          </div>
          {span !== null ? (
            <Stepper
              label={t`조원 나이 폭`}
              value={span}
              max={SPAN_MAX}
              text={span === 0 ? t`같은 또래만` : `${span}살 이내`}
              onChange={(value) => setOptions({ ...options, ageSpanYears: value })}
            />
          ) : null}
        </section>

        <PairSection
          title={t`꼭 같은 조`}
          count={togethers.data?.length}
          open={open === "together"}
          onToggle={() => toggle("together")}
        >
          <PairManager
            name={t`꼭 같은 조`}
            board={board}
            list={togethers}
            queryKey={queryKeys.groupTogethers(eventId)}
            onAdd={(pair) => addTogether(eventId, pair)}
            onRemove={(pairId) => removeTogether(eventId, pairId)}
          />
        </PairSection>

        {holder ? (
          <PairSection
            title={t`같은 조 피하기`}
            count={separations.data?.length}
            open={open === "apart"}
            onToggle={() => toggle("apart")}
          >
            <PairManager
              name={t`같은 조 피하기`}
              board={board}
              list={separations}
              queryKey={queryKeys.groupSeparations(eventId)}
              onAdd={(pair) => addSeparation(eventId, pair)}
              onRemove={(pairId) => removeSeparation(eventId, pairId)}
            />
          </PairSection>
        ) : null}

        <p className="group-auto-options__summary">
          {ready
            ? t`미배정 ${unassigned.toLocaleString("ko-KR")}명을 조 ${board.groups.length.toLocaleString("ko-KR")}개에 나눠요.`
            : t`조마다 조장을 먼저 정해 주세요.`}
        </p>
      </div>
    </ConfirmDialog>
  );
}

function PairSection({
  title,
  count,
  open,
  onToggle,
  children,
}: {
  title: string;
  count: number | undefined;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="group-auto-options__section" aria-label={title}>
      <div className="group-auto-options__head">
        <h3 className="group-auto-options__title">{title}</h3>
        <span className="group-auto-options__count">{count === undefined ? "" : `${count}쌍`}</span>
        <Button type="button" variant="tertiary" size={32} aria-expanded={open} aria-controls={id} onClick={onToggle}>
          {open ? "접기" : "관리"}
        </Button>
      </div>
      {open ? <div id={id}>{children}</div> : null}
    </section>
  );
}

/** − value + with the value said in words; the buttons stop at 0 and `max`. */
function Stepper({
  label,
  value,
  max,
  text,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  text: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="group-auto-options__stepper" role="group" aria-label={label}>
      <Button type="button" variant="secondary" size={32} aria-label={`${label} 줄이기`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </Button>
      <span className="group-auto-options__value" aria-live="polite">
        {text}
      </span>
      <Button type="button" variant="secondary" size={32} aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </Button>
    </div>
  );
}
