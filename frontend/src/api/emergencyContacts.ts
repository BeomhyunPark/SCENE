import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 비상 연락 (DEC-160, api.md "비상 연락"). Lines the operator types for the participant home card: a
 * name, and a phone, an address or both. The participant reads them from `home.emergencyContacts`.
 */
export type EmergencyContact = { name: string; phone: string | null; address: string | null };

export const EMERGENCY_MAX = 20;
export const EMERGENCY_NAME_MAX = 60;
export const EMERGENCY_PHONE_MAX = 30;
export const EMERGENCY_ADDRESS_MAX = 200;

/** 외교부 영사콜센터, 24시간, 어느 나라에서나 같은 번호. */
export const CONSULAR_CALL_CENTER: EmergencyContact = {
  name: "영사콜센터 (24시간)",
  phone: "+82-2-3210-0404",
  address: null,
};

export function getEmergencyContacts(eventId: string, signal?: AbortSignal): Promise<EmergencyContact[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/emergency-contacts`, { signal }).then(parseBody);
}

export function putEmergencyContacts(eventId: string, contacts: EmergencyContact[]): Promise<EmergencyContact[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/emergency-contacts`, {
    method: "PUT",
    body: { contacts },
  }).then(parseBody);
}

function parseBody(value: unknown): EmergencyContact[] {
  if (typeof value !== "object" || value === null || !("contacts" in value)) throw unexpected();
  const list = parseEmergencyContacts((value as { contacts: unknown }).contacts);
  if (list === null) throw unexpected();
  return list;
}

/** The lines of a server answer; null when it is not a list of them. A line that is not one is dropped. */
export function parseEmergencyContacts(value: unknown): EmergencyContact[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || record.name.length === 0) return [];
    const phone = typeof record.phone === "string" && record.phone.length > 0 ? record.phone : null;
    const address = typeof record.address === "string" && record.address.length > 0 ? record.address : null;
    if (!phone && !address) return [];
    return [{ name: record.name, phone, address }];
  });
}

/** `tel:` for a typed phone: digits and a leading +, the marks between them dropped. */
export function telHref(phone: string): string {
  const plus = phone.trim().startsWith("+");
  return `tel:${plus ? "+" : ""}${phone.replace(/\D/g, "")}`;
}

/** A map search for the address: 네이버 지도 in Korea, Google 지도 abroad. */
export function mapHref(address: string, abroad: boolean): string {
  const query = encodeURIComponent(address);
  return abroad ? `https://www.google.com/maps/search/?api=1&query=${query}` : `https://map.naver.com/p/search/${query}`;
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
