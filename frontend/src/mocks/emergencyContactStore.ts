import type { EmergencyContact } from "../api/emergencyContacts";
import { eventById } from "./operatorStore";

/** 비상 연락 lines per event (DEC-160), as EmergencyContactController keeps them. */
const stored = new Map<string, EmergencyContact[]>();

export function resetEmergencyContactStore(): void {
  stored.clear();
}

export function emergencyContactsOf(eventId: string): EmergencyContact[] {
  return stored.get(eventId) ?? [];
}

export function setEmergencyContacts(eventId: string, contacts: EmergencyContact[]): void {
  stored.set(eventId, contacts);
}

/** The lines the participant home carries; none once the event has ended, like the server. */
export function homeEmergencyContacts(eventId: string): EmergencyContact[] {
  const event = eventById(eventId);
  if (!event || event.lifecycleStatus === "ENDED" || event.lifecycleStatus === "ARCHIVED") return [];
  return emergencyContactsOf(eventId);
}
