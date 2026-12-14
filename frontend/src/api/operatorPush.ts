import { apiRequest } from "./client";
import { ApiError } from "./errors";

/** Web push on this browser for the signed-in operator (#1214). `available` is false without a server key. */
export type OperatorPushInfo = { available: boolean; publicKey: string | null };

export function getOperatorPush(signal?: AbortSignal): Promise<OperatorPushInfo> {
  return apiRequest<unknown>("/api/v1/operator/push", { signal }).then((value) => {
    const info = value as Partial<OperatorPushInfo> | null;
    if (typeof info !== "object" || info === null || typeof info.available !== "boolean") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    const publicKey = typeof info.publicKey === "string" && info.publicKey.length > 0 ? info.publicKey : null;
    return { available: info.available && publicKey !== null, publicKey };
  });
}

export function saveOperatorPushSubscription(subscription: PushSubscriptionJSON): Promise<void> {
  return apiRequest<void>("/api/v1/operator/push-subscription", { method: "PUT", body: subscription });
}

export function deleteOperatorPushSubscription(endpoint: string): Promise<void> {
  return apiRequest<void>("/api/v1/operator/push-subscription", { method: "DELETE", body: { endpoint } });
}
