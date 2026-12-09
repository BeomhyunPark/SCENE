import { apiRequest } from "./client";
import { ApiError } from "./errors";

/** One plan of the 플랜·결제 tab (#889, api.md "조직 플랜"). `activeEventLimit` null is no limit. */
export type PlanItem = {
  code: string;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  activeEventLimit: number | null;
};

/**
 * The organization's plan (#889). Only its OWNER reads it. `activeEvents` counts events being
 * prepared or running; ended ones do not count. `limitEnforced` false means the limit is shown but
 * creating events is not refused.
 */
export type SpacePlan = {
  current: string;
  activeEvents: number;
  limitEnforced: boolean;
  yearlyDiscountPercent: number;
  plans: PlanItem[];
};

function isPlanItem(value: unknown): value is PlanItem {
  const item = value as Partial<PlanItem> | null;
  return (
    typeof item === "object" &&
    item !== null &&
    typeof item.code === "string" &&
    typeof item.name === "string" &&
    typeof item.monthlyPrice === "number" &&
    typeof item.yearlyPrice === "number" &&
    (item.activeEventLimit === undefined || item.activeEventLimit === null || typeof item.activeEventLimit === "number")
  );
}

export function getSpacePlan(spaceId: string, signal?: AbortSignal): Promise<SpacePlan> {
  return apiRequest<unknown>(`/api/v1/operator/spaces/${spaceId}/plan`, { signal }).then((value) => {
    const plan = value as Partial<SpacePlan> | null;
    if (
      typeof plan !== "object" ||
      plan === null ||
      typeof plan.current !== "string" ||
      typeof plan.activeEvents !== "number" ||
      typeof plan.limitEnforced !== "boolean" ||
      typeof plan.yearlyDiscountPercent !== "number" ||
      !Array.isArray(plan.plans) ||
      !plan.plans.every(isPlanItem)
    ) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return {
      current: plan.current,
      activeEvents: plan.activeEvents,
      limitEnforced: plan.limitEnforced,
      yearlyDiscountPercent: plan.yearlyDiscountPercent,
      plans: plan.plans.map((item) => ({ ...item, activeEventLimit: item.activeEventLimit ?? null })),
    };
  });
}
