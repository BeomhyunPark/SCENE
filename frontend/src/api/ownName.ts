import { apiRequest } from "./client";

/** `displayName` is what others see. `customName` is the one set at this level, or null. */
export type OwnName = { displayName: string; customName: string | null };

export const NAME_MAX = 50;

/** Event name, else organization name, else Google name. A blank name clears the one at that level. */
export function getSpaceName(spaceId: string): Promise<OwnName> {
  return apiRequest<OwnName>(`/api/v1/operator/spaces/${spaceId}/me/name`);
}

export function setSpaceName(
  spaceId: string,
  displayName: string,
): Promise<OwnName> {
  return apiRequest<OwnName>(`/api/v1/operator/spaces/${spaceId}/me/name`, {
    method: "PUT",
    body: { displayName },
  });
}

export function setEventName(
  eventId: string,
  displayName: string,
): Promise<OwnName> {
  return apiRequest<OwnName>(`/api/v1/operator/events/${eventId}/me/name`, {
    method: "PUT",
    body: { displayName },
  });
}
