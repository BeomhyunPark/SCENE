import { http, HttpResponse } from "msw";
import { currentOperator } from "./session";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { renameOperator } from "../taskStore";
import { localUsers } from "../fixtures/seed";

/** The organization name each operator set for themselves, by `spaceId/userId`. */
const spaceNames = new Map<string, string>();

export function resetOwnNames(): void {
  spaceNames.clear();
}

export function spaceNameOf(spaceId: string, userId: string): string | null {
  return spaceNames.get(`${spaceId}/${userId}`) ?? null;
}

function googleName(userId: string): string {
  return localUsers.find((user) => user.userId === userId)?.displayName ?? "";
}

function cleaned(body: unknown): string | null | "invalid" {
  const raw =
    typeof body === "object" && body !== null && "displayName" in body
      ? (body as { displayName: unknown }).displayName
      : "";
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name === "") return null;
  return Array.from(name).length > 50 ? "invalid" : name;
}

export const ownNameHandlers = [
  http.get("/api/v1/operator/spaces/:spaceId/me/name", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const custom = spaceNameOf(String(params.spaceId), operator.userId);
    return HttpResponse.json({
      displayName: custom ?? googleName(operator.userId),
      customName: custom,
    });
  }),
  http.put(
    "/api/v1/operator/spaces/:spaceId/me/name",
    async ({ request, params, cookies }) => {
      if (!csrfMatches(request, cookies))
        return problem(403, "FORBIDDEN", { detail: "hidden" });
      const operator = currentOperator();
      if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
      const name = cleaned(await request.json().catch(() => null));
      if (name === "invalid")
        return problem(400, "VALIDATION_FAILED", { detail: "hidden" });
      const key = `${String(params.spaceId)}/${operator.userId}`;
      if (name === null) spaceNames.delete(key);
      else spaceNames.set(key, name);
      return HttpResponse.json({
        displayName: name ?? googleName(operator.userId),
        customName: name,
      });
    },
  ),
  http.put(
    "/api/v1/operator/events/:eventId/me/name",
    async ({ request, params, cookies }) => {
      if (!csrfMatches(request, cookies))
        return problem(403, "FORBIDDEN", { detail: "hidden" });
      const operator = currentOperator();
      if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
      const name = cleaned(await request.json().catch(() => null));
      if (name === "invalid")
        return problem(400, "VALIDATION_FAILED", { detail: "hidden" });
      const row = renameOperator(
        String(params.eventId),
        operator.userId,
        name,
        googleName(operator.userId),
      );
      if (!row) return problem(404, "RESOURCE_NOT_FOUND", { detail: "hidden" });
      return HttpResponse.json({
        displayName: row.displayName,
        customName: name,
      });
    },
  ),
];
