import { apiRequest } from "./client";
import type { ItemPage } from "./types";

export type SpaceRole = "OWNER" | "ADMIN" | "MEMBER";

export type SpaceListItem = {
  spaceId: string;
  name: string;
  role: SpaceRole;
  /** Whether the organization agreed to the current 이용약관 (V82). An OWNER is asked when false. */
  termsAgreed?: boolean;
};

/** The version of /terms the screen shows; the server takes only this one (TermsAgreements.CURRENT). */
export const TERMS_VERSION = "2026-12-24";

/** Only an active space OWNER or ADMIN creates events; a MEMBER joins as an operator (DEC-077). */
export function mayCreateEvents(role: SpaceRole | undefined): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/** Someone owns at most one organization they made; being a member elsewhere is fine (DEC-172). */
export function mayRegisterSpace(items: SpaceListItem[]): boolean {
  return items.every((item) => item.role !== "OWNER");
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

/** Only someone who owns no organization makes one; they become its OWNER (DEC-097, DEC-172). */
export function createSpace(values: SpaceProfileValues): Promise<SpaceListItem> {
  return apiRequest<SpaceListItem>("/api/v1/operator/spaces", {
    method: "POST",
    body: { ...values, authorityConfirmed: true, termsAgreed: true },
  });
}

/** An organization made before the current terms agrees now. Active OWNER only. */
export function agreeTerms(spaceId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/operator/spaces/${spaceId}/terms-agreement`, {
    method: "POST",
    body: { version: TERMS_VERSION },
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
