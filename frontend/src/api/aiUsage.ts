import { apiRequest } from "./client";
import { ApiError } from "./errors";

/** One answered AI call (DEC-164). `userName` is null in one's own list and in rows from before names were kept. */
export type AiUsageItem = {
  seq: number;
  createdAt: string;
  feature: string;
  credits: number;
  eventName: string | null;
  userName: string | null;
};

/** `remaining` is what the organization has left this month, null for someone in no organization. */
export type AiUsagePage = { items: AiUsageItem[]; remaining: number | null; nextBefore: number | null };

function parseItem(value: unknown): AiUsageItem {
  const item = value as Partial<AiUsageItem> | null;
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.seq !== "number" ||
    typeof item.createdAt !== "string" ||
    typeof item.feature !== "string" ||
    typeof item.credits !== "number"
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  return {
    seq: item.seq,
    createdAt: item.createdAt,
    feature: item.feature,
    credits: item.credits,
    eventName: item.eventName ?? null,
    userName: item.userName ?? null,
  };
}

/** The organization's calls for its OWNER, one's own for anyone else. Newest first. */
export function listAiUsage(spaceId: string | null, before: number | null, signal?: AbortSignal): Promise<AiUsagePage> {
  return apiRequest<unknown>("/api/v1/operator/ai-usage", {
    query: { spaceId: spaceId ?? undefined, before: before ?? undefined },
    signal,
  }).then((value) => {
    const page = value as { items?: unknown; balance?: { remaining?: unknown } | null; nextBefore?: unknown } | null;
    if (typeof page !== "object" || page === null || !Array.isArray(page.items)) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return {
      items: page.items.map(parseItem),
      remaining: typeof page.balance?.remaining === "number" ? page.balance.remaining : null,
      nextBefore: typeof page.nextBefore === "number" ? page.nextBefore : null,
    };
  });
}
