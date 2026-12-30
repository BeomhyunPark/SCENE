import { http, HttpResponse } from "msw";
import { currentOperator, currentSessionEmail } from "./session";
import { csrfMatches } from "../csrf";
import { problem } from "../problem";
import { normalizeKoreanPhone } from "../../api/koreanPhone";
import { TERMS_VERSION } from "../../api/spaces";
import {
  createOwnedSpace,
  eventsFor,
  markTermsAgreed,
  operatorRequests,
  profileOf,
  replaceProfile,
  roleIn,
  spacesFor,
  termsAgreedIn,
} from "../operatorStore";

const LIMITS = { name: 200, region: 100, contactPhone: 50, leaderName: 100 } as const;
type Field = keyof typeof LIMITS;
const FIELDS = Object.keys(LIMITS) as Field[];

type Values = Record<Field, string>;

/** Same rules as SpaceProfileService: four required strings, a Korean phone number, no other key. */
function parse(body: unknown, allowed: readonly string[]): Values | { field: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { field: "name" };
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) return { field: key };
  }
  const values = {} as Values;
  for (const field of FIELDS) {
    const raw = record[field];
    if (typeof raw !== "string") return { field };
    const value = raw.trim();
    if (value === "" || value.length > LIMITS[field]) return { field };
    values[field] = value;
  }
  const phone = normalizeKoreanPhone(values.contactPhone);
  if (!phone) return { field: "contactPhone" };
  values.contactPhone = phone;
  return values;
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** Active OWNER only, like the server; no LEFT rows exist in the mock. */
function ownerCheck(spaceId: string, userId: string): Response | null {
  const role = roleIn(spaceId, userId);
  if (!role) return problem(404, "RESOURCE_NOT_FOUND");
  if (role !== "OWNER") return problem(403, "FORBIDDEN");
  return null;
}

export const spaceHandlers = [
  http.get("/api/v1/operator/spaces", ({ request }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const url = new URL(request.url);
    if (url.searchParams.has("sort")) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "sort" }] });
    }
    const items = spacesFor(operator.userId).map((space) => ({
      spaceId: space.spaceId,
      name: space.name,
      role: space.role,
      termsAgreed: termsAgreedIn(space.spaceId),
    }));
    return HttpResponse.json({
      items,
      page: { number: 0, size: 50, totalItems: items.length, totalPages: items.length === 0 ? 0 : 1 },
    });
  }),

  // DEC-097 (#584): someone who owns no organization makes one (DEC-172) and becomes its OWNER.
  http.post("/api/v1/operator/spaces", async ({ request, cookies }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const body = await readJson(request);
    operatorRequests.push({ method: "POST", url: "/api/v1/operator/spaces", body });
    if (!currentSessionEmail()) return problem(403, "EMAIL_NOT_VERIFIED");
    if (spacesFor(operator.userId).some((space) => space.role === "OWNER")) return problem(409, "CONFLICT");
    const parsed = parse(body, [...FIELDS, "authorityConfirmed", "termsAgreed"]);
    if ("field" in parsed) return problem(400, "VALIDATION_FAILED", { errors: [{ field: parsed.field }] });
    if ((body as Record<string, unknown>).authorityConfirmed !== true) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "authorityConfirmed" }] });
    }
    if ((body as Record<string, unknown>).termsAgreed !== true) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "termsAgreed" }] });
    }
    const spaceId = createOwnedSpace(operator.userId, parsed);
    return HttpResponse.json({ spaceId, name: parsed.name, role: "OWNER" }, { status: 201 });
  }),

  // Shaped like SpaceProfileController.agreeTerms (V82): active OWNER, the current version only.
  http.post("/api/v1/operator/spaces/:spaceId/terms-agreement", async ({ request, params, cookies }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const spaceId = String(params.spaceId);
    const body = await readJson(request);
    operatorRequests.push({ method: "POST", url: `/api/v1/operator/spaces/${spaceId}/terms-agreement`, body });
    const role = roleIn(spaceId, operator.userId);
    if (!role) return problem(404, "RESOURCE_NOT_FOUND");
    if (role !== "OWNER") return problem(403, "FORBIDDEN");
    if ((body as Record<string, unknown> | null)?.version !== TERMS_VERSION) {
      return problem(400, "VALIDATION_FAILED", { errors: [{ field: "version" }] });
    }
    markTermsAgreed(spaceId);
    return new HttpResponse(null, { status: 204 });
  }),

  // Shaped like SpacePlanController (#889): OWNER only, every organization on FREE, limits off.
  http.get("/api/v1/operator/spaces/:spaceId/plan", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const spaceId = String(params.spaceId);
    const role = roleIn(spaceId, operator.userId);
    if (!role) return problem(404, "RESOURCE_NOT_FOUND");
    if (role !== "OWNER") return problem(403, "FORBIDDEN");
    const activeEvents = eventsFor(spaceId).filter(
      (event) => event.lifecycleStatus === "DRAFT" || event.lifecycleStatus === "ACTIVE",
    ).length;
    return HttpResponse.json(
      {
        current: "FREE",
        activeEvents,
        limitEnforced: false,
        yearlyDiscountPercent: 17,
        plans: [
          { code: "FREE", name: "무료", monthlyPrice: 0, yearlyPrice: 0, activeEventLimit: 1 },
          { code: "STANDARD", name: "스탠다드", monthlyPrice: 19000, yearlyPrice: 190000, activeEventLimit: 5 },
          { code: "PRO", name: "프로", monthlyPrice: 49000, yearlyPrice: 490000, activeEventLimit: null },
        ],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }),

  http.get("/api/v1/operator/spaces/:spaceId/profile", ({ params }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    const spaceId = String(params.spaceId);
    return ownerCheck(spaceId, operator.userId) ?? HttpResponse.json(profileOf(spaceId));
  }),

  http.put("/api/v1/operator/spaces/:spaceId/profile", async ({ request, params, cookies }) => {
    const operator = currentOperator();
    if (!operator) return problem(401, "AUTHENTICATION_REQUIRED");
    if (!csrfMatches(request, cookies)) return problem(403, "FORBIDDEN");
    const spaceId = String(params.spaceId);
    const denied = ownerCheck(spaceId, operator.userId);
    if (denied) return denied;
    const body = await readJson(request);
    operatorRequests.push({ method: "PUT", url: `/api/v1/operator/spaces/${spaceId}/profile`, body });
    const parsed = parse(body, FIELDS);
    if ("field" in parsed) return problem(400, "VALIDATION_FAILED", { errors: [{ field: parsed.field }] });
    return HttpResponse.json(replaceProfile(spaceId, parsed));
  }),
];
