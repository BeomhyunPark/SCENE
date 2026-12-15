import { memberScope } from "../participantStore";
import { problem } from "../problem";

/**
 * DEC-130 §5: runs a personal participant handler as the family member in `?participantId=`, like the
 * server's `ParticipantSessionCookie.require`; the session is put back afterwards.
 */
export async function asMember(
  request: Request,
  handle: () => Response | Promise<Response>,
): Promise<Response> {
  const scope = memberScope(request);
  if (!("restore" in scope))
    return problem(scope.status, scope.code, { detail: "hidden" });
  try {
    return await handle();
  } finally {
    scope.restore();
  }
}
