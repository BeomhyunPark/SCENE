import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getSpacePlan, type PlanItem, type SpacePlan } from "../api/spacePlan";
import { Button } from "./Button";
import { RetryButton } from "./RetryButton";
import { SpacePage } from "./SpacePage";
import "./SpacePlan.css";

/** Shown when a button needs payment, which waits for business registration and a PG contract (#889). */
export const PAYMENT_PENDING_TEXT = "결제는 준비 중이에요.";

/**
 * 조직 › 플랜·결제 tab (#889, Figma 2503:86255): the current plan and events in progress, the plans
 * side by side by month or year, then payment method and invoices. Only the OWNER sees the tab; the
 * server answers 403 to anyone else. Changing plan and paying are not open yet, so those buttons say so.
 */
export function SpacePlanPage() {
  return (
    <SpacePage>
      {({ spaceId, role }) =>
        role === "OWNER" ? (
          <PlanBody spaceId={spaceId} />
        ) : (
          <section className="space-settings__card">
            <p className="space-settings__body">플랜은 조직 대표 관리자만 볼 수 있어요.</p>
          </section>
        )
      }
    </SpacePage>
  );
}

function PlanBody({ spaceId }: { spaceId: string }) {
  const plan = useQuery({
    queryKey: queryKeys.spacePlan(spaceId),
    queryFn: ({ signal }) => getSpacePlan(spaceId, signal),
  });
  const [pending, setPending] = useState<string | null>(null);

  if (plan.isPending) {
    return (
      <p className="space-settings__body" role="status" aria-busy="true">
        불러오는 중이에요.
      </p>
    );
  }
  if (plan.isError) {
    return (
      <section className="space-settings__card">
        <p className="space-settings__body" role="status">
          불러오지 못했어요.
        </p>
        <RetryButton onClick={() => reloadQuery(plan)}>다시 시도</RetryButton>
      </section>
    );
  }
  const current = plan.data.plans.find((item) => item.code === plan.data.current);
  return (
    <>
      {current ? <CurrentPlan plan={plan.data} current={current} /> : null}
      <ComparePlans plan={plan.data} onChoose={() => setPending("plans")} pending={pending === "plans"} />
      <section className="space-settings__card space-plan__section" aria-labelledby="space-plan-payment">
        <h2 id="space-plan-payment" className="space-settings__title">
          결제 수단
        </h2>
        <p className="space-settings__body">등록된 결제 수단이 없어요.</p>
        <Button type="button" variant="secondary" size={40} className="space-plan__inline-action" onClick={() => setPending("payment")}>
          결제 수단 등록
        </Button>
        {pending === "payment" ? (
          <p className="space-settings__body" role="status">
            {PAYMENT_PENDING_TEXT}
          </p>
        ) : null}
      </section>
      <section className="space-settings__card space-plan__section" aria-labelledby="space-plan-invoices">
        <h2 id="space-plan-invoices" className="space-settings__title">
          청구 내역
        </h2>
        <p className="space-settings__body">아직 청구 내역이 없어요.</p>
      </section>
    </>
  );
}

function CurrentPlan({ plan, current }: { plan: SpacePlan; current: PlanItem }) {
  const limit = plan.limitEnforced ? current.activeEventLimit : null;
  return (
    <section className="space-settings__card space-plan__section" aria-labelledby="space-plan-current">
      <h2 id="space-plan-current" className="space-settings__title">
        현재 플랜
      </h2>
      <dl className="space-plan__facts">
        <dt>플랜</dt>
        <dd>{current.monthlyPrice > 0 ? `${current.name} · ${won(current.monthlyPrice)}/월` : current.name}</dd>
        <dt>진행 중인 행사</dt>
        <dd>
          {limit === null ? `${plan.activeEvents}개` : `${plan.activeEvents} / ${limit}개`}
          {limit === null ? null : (
            <span className="space-plan__meter" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (plan.activeEvents / Math.max(limit, 1)) * 100)}%` }} />
            </span>
          )}
        </dd>
      </dl>
    </section>
  );
}

function ComparePlans({ plan, onChoose, pending }: { plan: SpacePlan; onChoose: () => void; pending: boolean }) {
  const [yearly, setYearly] = useState(false);
  return (
    <section className="space-settings__card space-plan__section space-plan__compare" aria-labelledby="space-plan-compare">
      <div className="space-plan__compare-head">
        <h2 id="space-plan-compare" className="space-settings__title">
          플랜 비교
        </h2>
        <div className="space-plan__period" role="group" aria-label="결제 주기">
          <Button type="button" variant={yearly ? "secondary" : "primary"} size={32} aria-pressed={!yearly} onClick={() => setYearly(false)}>
            월 결제
          </Button>
          <Button type="button" variant={yearly ? "primary" : "secondary"} size={32} aria-pressed={yearly} onClick={() => setYearly(true)}>
            연 결제 · {plan.yearlyDiscountPercent}% 할인
          </Button>
        </div>
      </div>
      <ul className="space-plan__cards" aria-label="플랜">
        {plan.plans.map((item) => {
          const isCurrent = item.code === plan.current;
          return (
            <li key={item.code} className={isCurrent ? "space-plan__card space-plan__card--current" : "space-plan__card"}>
              <p className="space-plan__name">
                {item.name}
                {isCurrent ? <span className="space-plan__badge">지금 플랜</span> : null}
              </p>
              <p className="space-plan__price">
                {won(yearly ? item.yearlyPrice : item.monthlyPrice)}
                {item.monthlyPrice > 0 ? <span>{yearly ? "/년" : "/월"}</span> : null}
              </p>
              <p className="space-plan__limit">
                {item.activeEventLimit === null ? "진행 중인 행사 제한 없음" : `진행 중인 행사 ${item.activeEventLimit}개`}
              </p>
              {isCurrent ? (
                <Button type="button" variant="secondary" size={40} disabled>
                  지금 쓰는 플랜
                </Button>
              ) : (
                <Button type="button" variant={item.monthlyPrice > 0 ? "primary" : "secondary"} size={40} onClick={onChoose}>
                  {toParticle(item.name)} 바꾸기
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {pending ? (
        <p className="space-settings__body" role="status">
          {PAYMENT_PENDING_TEXT}
        </p>
      ) : null}
    </section>
  );
}

function won(value: number): string {
  return `₩${value.toLocaleString("ko-KR")}`;
}

/** "스탠다드로", "프로로", but a name ending in a final consonant other than ㄹ takes "으로". */
function toParticle(name: string): string {
  const last = name.charCodeAt(name.length - 1) - 0xac00;
  if (last < 0 || last > 11171) return `${name}로`;
  const final = last % 28;
  return final === 0 || final === 8 ? `${name}로` : `${name}으로`;
}
