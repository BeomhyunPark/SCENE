import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * Web push on this phone (D7 #582, DEC-097, api.md "참가자 웹 푸시"). `available` is false when the
 * server has no VAPID key; the screen then shows nothing about push.
 */
export type ParticipantPushInfo = { available: boolean; publicKey: string | null };

export function getParticipantPush(signal?: AbortSignal): Promise<ParticipantPushInfo> {
  return apiRequest<unknown>("/api/v1/participant/push", { signal }).then((value) => {
    const info = value as Partial<ParticipantPushInfo> | null;
    if (typeof info !== "object" || info === null || typeof info.available !== "boolean") {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    const publicKey = typeof info.publicKey === "string" && info.publicKey.length > 0 ? info.publicKey : null;
    return { available: info.available && publicKey !== null, publicKey };
  });
}

/** `PushSubscription.toJSON()`: the server keeps it for this session (logout removes it). */
export function saveParticipantPushSubscription(subscription: PushSubscriptionJSON): Promise<void> {
  return apiRequest<void>("/api/v1/participant/push-subscription", { method: "PUT", body: subscription });
}

export function deleteParticipantPushSubscription(endpoint: string): Promise<void> {
  return apiRequest<void>("/api/v1/participant/push-subscription", { method: "DELETE", body: { endpoint } });
}
