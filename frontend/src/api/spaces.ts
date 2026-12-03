import { apiRequest } from "./client";
import type { ItemPage } from "./types";

export type SpaceRole = "OWNER" | "ADMIN" | "MEMBER";

export type SpaceListItem = {
  spaceId: string;
  name: string;
  role: SpaceRole;
};

/** Only an active space OWNER or ADMIN creates events; a MEMBER joins as an operator (DEC-077). */
export function mayCreateEvents(role: SpaceRole | undefined): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function listMySpaces(): Promise<ItemPage<SpaceListItem>> {
  return apiRequest<ItemPage<SpaceListItem>>("/api/v1/operator/spaces");
}

/** The four values a creator enters; edited only on organization settings (DEC-097). */
export type SpaceProfileValues = {
  name: string;
  region: string;
  contactPhone: string;
  leaderName: string;
};

/** Spaces made before DEC-097 (the bootstrap space) have no region, contact or leader yet. */
export type SpaceProfile = {
  spaceId: string;
  name: string;
  region: string | null;
  contactPhone: string | null;
  leaderName: string | null;
};

/** Only someone with no active membership makes one; they become its OWNER (DEC-097). */
export function createSpace(values: SpaceProfileValues): Promise<SpaceListItem> {
  return apiRequest<SpaceListItem>("/api/v1/operator/spaces", {
    method: "POST",
    body: { ...values, authorityConfirmed: true },
  });
}

/** Active space OWNER only. */
export function getSpaceProfile(spaceId: string, signal?: AbortSignal): Promise<SpaceProfile> {
  return apiRequest<SpaceProfile>(`/api/v1/operator/spaces/${encodeURIComponent(spaceId)}/profile`, { signal });
}

export function replaceSpaceProfile(spaceId: string, values: SpaceProfileValues): Promise<SpaceProfile> {
  return apiRequest<SpaceProfile>(`/api/v1/operator/spaces/${encodeURIComponent(spaceId)}/profile`, {
    method: "PUT",
    body: values,
  });
}
