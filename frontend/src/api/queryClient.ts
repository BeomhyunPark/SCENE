import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "./errors";

/**
 * Reads try once more after a lost answer or a 5xx. Saves do not by default (#1030): a save whose answer
 * was lost may already be stored, and sending it again turns that success into a 409 (EDITS_CLOSED,
 * a stale revision). A save that is the same however often it is sent may opt in with `retryRead`;
 * check-ins carry their own Idempotency-Key queue (checkInDelivery.ts).
 */
export function retryRead(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status >= 400 && error.status < 500) {
    return false;
  }
  // The mail server may have taken the first try anyway; the operator decides whether to send again.
  if (isApiError(error, "MAIL_SEND_FAILED")) {
    return false;
  }
  return failureCount < 1;
}

export function reloadQuery(query: { refetch: () => Promise<unknown> }): Promise<unknown> {
  return query["refetch"]();
}

/** A background read (#408): an in-flight fetch, such as a "더 보기" page, is joined rather than cut off. */
export function pollQuery(query: { refetch: (options: { cancelRefetch: boolean }) => Promise<unknown> }): Promise<unknown> {
  return query["refetch"]({ cancelRefetch: false });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: retryRead },
      mutations: { retry: false },
    },
  });
}
