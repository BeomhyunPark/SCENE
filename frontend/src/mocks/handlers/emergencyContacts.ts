import { http, HttpResponse } from "msw";
import type { EmergencyContact } from "../../api/emergencyContacts";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { bumpFeed } from "../participantFeedStore";
import { emergencyContactsOf, setEmergencyContacts } from "../emergencyContactStore";
import { eventById, operatorRequests } from "../operatorStore";
import { currentOperator } from "./session";

/** Shaped like EmergencyContactController (DEC-160, api.md "비상 연락"). The mock checks login and limits. */
function line(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length > max) return undefined;
  return text || null;
}

function invalid(field: string) {
  return problem(400, "VALIDATION_FAILED", { errors: [{ field }] });
}

export const emergencyContactHandlers = [
  http.get("/api/v1/operator/events/:eventId/emergency-contacts", ({ params }) => {
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    if (!eventById(eventId)) return problem(404, "RESOURCE_NOT_FOUND");
    return HttpResponse.json({ contacts: emergencyContactsOf(eventId) });
  }),
  http.put("/api/v1/operator/events/:eventId/emergency-contacts", async ({ request, cookies, params }) => {
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    if (!currentOperator()) return problem(401, "AUTHENTICATION_REQUIRED");
    const eventId = String(params.eventId);
    const event = eventById(eventId);
    if (!event) return problem(404, "RESOURCE_NOT_FOUND");
    const body = (await request.json()) as Record<string, unknown> | null;
    operatorRequests.push({ method: "PUT", url: new URL(request.url).pathname, body });
    const list = body?.contacts;
    if (!Array.isArray(list) || list.length > 20) return invalid("contacts");
    const contacts: EmergencyContact[] = [];
    for (const item of list as Record<string, unknown>[]) {
      const name = line(item?.name, 60);
      const phone = line(item?.phone, 30);
      const address = line(item?.address, 200);
      if (!name) return invalid("name");
      if (phone === undefined || address === undefined) return invalid(phone === undefined ? "phone" : "address");
      if (!phone && !address) return invalid("phone");
      if (phone && !/^\+?[0-9][0-9 ()\-.]*$/.test(phone)) return invalid("phone");
      contacts.push({ name, phone, address });
    }
    if (event.lifecycleStatus === "ARCHIVED") return problem(409, "EVENT_ARCHIVED");
    if (JSON.stringify(emergencyContactsOf(eventId)) !== JSON.stringify(contacts)) {
      setEmergencyContacts(eventId, contacts);
      bumpFeed(eventId, "home");
    }
    return HttpResponse.json({ contacts });
  }),
];
