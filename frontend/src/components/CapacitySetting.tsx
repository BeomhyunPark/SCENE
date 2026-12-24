import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CAPACITY_SEATS_MAX,
  METHOD_LABELS,
  getCapacity,
  removeCapacity,
  saveCapacity,
  type CapacityMethod,
  type CapacityState,
} from "../api/capacity";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import "./CapacitySetting.css";

const METHODS: { method: CapacityMethod; hint: string }[] = [
  { method: "FIRST_COME", hint: "넘치면 대기" },
  { method: "LOTTERY", hint: "마감 뒤 뽑기" },
  { method: "MANUAL", hint: "운영진이 확정" },
];

/**
 * "정원" (DEC-158, #1425): how many the event takes and how they are chosen. It sits in the
 * application state block beside 신청 기간. Without seats the event takes everyone as before. The
 * lottery is drawn on 참가 현황, after the 신청 기간 ends; no other time is asked here.
 */
export function CapacitySetting({ eventId, canWrite }: { eventId: string; canWrite: boolean }) {
  const id = useId();
  const queryClient = useQueryClient();
  const capacity = useQuery({ queryKey: queryKeys.capacity(eventId), queryFn: ({ signal }) => getCapacity(eventId, signal) });
  const [open, setOpen] = useState(false);
  const [seats, setSeats] = useState("");
  const [method, setMethod] = useState<CapacityMethod>("FIRST_COME");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");

  const state = capacity.data;
  if (!state) return null;
  const settings = state.settings;
  if (!canWrite && !settings) return null;

  function start() {
    setSeats(settings ? String(settings.seats) : "");
    setMethod(settings?.method ?? "FIRST_COME");
    setProblem("");
    setOpen(true);
  }

  function saved(next: CapacityState) {
    queryClient.setQueryData(queryKeys.capacity(eventId), next);
    void queryClient.invalidateQueries({ queryKey: queryKeys.applicationTable(eventId) });
    setOpen(false);
  }

  async function run(action: () => Promise<CapacityState>) {
    setPending(true);
    setProblem("");
    try {
      saved(await action());
    } catch (caught) {
      if (isApiError(caught, "CONCURRENT_MODIFICATION")) void queryClient.invalidateQueries({ queryKey: queryKeys.capacity(eventId) });
      setProblem(failure(caught));
    } finally {
      setPending(false);
    }
  }

  function save() {
    const value = Number(seats);
    if (!Number.isInteger(value) || value < 1 || value > CAPACITY_SEATS_MAX) {
      setProblem("1명 이상으로 적어 주세요.");
      return;
    }
    void run(() => saveCapacity(eventId, { seats: value, method }, settings?.version ?? 0));
  }

  return (
    <section className="registration-setup__edits capacity-setting" aria-labelledby={`${id}-title`}>
      <div className="registration-setup__edits-copy">
        <h3 id={`${id}-title`}>정원</h3>
        <p>{settings ? `${settings.seats}명 · ${METHOD_LABELS[settings.method]}` : "정하지 않음"}</p>
      </div>
      {canWrite ? (
        <Button type="button" variant="secondary" size={40} onClick={start}>
          {settings ? "바꾸기" : "정원 정하기"}
        </Button>
      ) : null}
      {open ? (
        <ConfirmDialog
          title="정원"
          dismiss="닫기"
          dismissDisabled={pending}
          onClose={() => setOpen(false)}
          actions={
            <>
              {settings ? (
                <DialogAction
                  variant="tertiary"
                  className="capacity-setting__remove"
                  disabled={pending}
                  onClick={() => void run(() => removeCapacity(eventId, settings.version))}
                >
                  정원 없애기
                </DialogAction>
              ) : null}
              <DialogAction variant="primary" loading={pending} onClick={save}>
                저장
              </DialogAction>
            </>
          }
        >
          <form
            className="capacity-setting__form"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label className="capacity-setting__label" htmlFor={`${id}-seats`}>
              몇 명까지
            </label>
            <span className="capacity-setting__seats">
              <input
                id={`${id}-seats`}
                data-autofocus
                inputMode="numeric"
                value={seats}
                onChange={(change) => setSeats(change.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              <span aria-hidden="true">명</span>
            </span>
            <p className="capacity-setting__label" id={`${id}-method`}>
              정하는 방법
            </p>
            <div className="capacity-setting__methods" role="radiogroup" aria-labelledby={`${id}-method`}>
              {METHODS.map((item) => (
                <label
                  key={item.method}
                  className={`capacity-setting__method${method === item.method ? " capacity-setting__method--on" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${id}-method`}
                    checked={method === item.method}
                    onChange={() => setMethod(item.method)}
                  />
                  <span>{METHOD_LABELS[item.method]}</span>
                  <small>{item.hint}</small>
                </label>
              ))}
            </div>
            {problem ? (
              <p className="registration-setup__alert" role="alert">
                {problem}
              </p>
            ) : null}
          </form>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

function failure(caught: unknown): string {
  if (isApiError(caught, "FORBIDDEN")) return "정원을 바꿀 권한이 없어요.";
  if (isApiError(caught, "CONCURRENT_MODIFICATION")) return "다른 운영자가 먼저 바꿨어요. 다시 확인해 주세요.";
  if (isApiError(caught, "EVENT_ENDED", "EVENT_ARCHIVED")) return "끝난 행사는 정원을 바꿀 수 없어요.";
  if (isApiError(caught, "VALIDATION_FAILED")) return "1명 이상으로 적어 주세요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}
