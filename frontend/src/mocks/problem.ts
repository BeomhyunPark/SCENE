import { HttpResponse } from "msw";

export function problem(
  status: number,
  code: string,
  extra?: {
    errors?: { field: string }[];
    eventStatus?: string;
    reason?: string;
    task?: unknown;
    detail?: string;
    lifecycleVersion?: number;
    currentStatus?: string;
    command?: string;
    version?: number;
    warnings?: { openTasks: number };
    conflicts?: (
      | { participantId: string; currentGroupId: string | null }
      | { participantId: string; currentRoomId: string | null }
      | { participantId: string; currentRideId: string | null }
    )[];
    boardVersion?: number;
    participantIds?: string[];
    unassignedCount?: number;
    checkedInCount?: number;
    notLodgingAssignedCount?: number;
    applicationStatus?: string;
    retryAfterSeconds?: number;
    opensAt?: string;
    startDate?: string;
    endDate?: string;
    revision?: number;
    applicationId?: string;
    status?: string;
    plan?: string;
    limit?: number;
  },
): Response {
  return HttpResponse.json(
    {
      type: `urn:scene:problem:${code.toLowerCase().replaceAll("_", "-")}`,
      title: code,
      status,
      detail: "",
      code,
      traceId: "mock-trace",
      ...extra,
    },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}
