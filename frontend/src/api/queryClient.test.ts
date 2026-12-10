import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { ApiError } from "./errors";
import { createQueryClient } from "./queryClient";

/**
 * #1030: a save whose answer was lost (status 0) or came back 5xx may already be stored. Sending it
 * again on its own turns that success into a 409 — EDITS_CLOSED for a public application, a stale
 * expectedRevision for an operator edit. Saves go out once; reads still try once more.
 */
describe("createQueryClient retries (#1030)", () => {
  it.each([
    ["a lost answer", 0],
    ["a server error", 503],
  ])("does not send a save again after %s", async (_name, status) => {
    const client = createQueryClient();
    let calls = 0;
    const save = new MutationObserver(client, {
      mutationFn: async () => {
        calls += 1;
        throw new ApiError({ status, code: status === 0 ? "NETWORK_ERROR" : "INTERNAL_ERROR" });
      },
    });

    await expect(save.mutate()).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(1);
  });

  it("still reads once more after a lost answer", async () => {
    const client = createQueryClient();
    client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retryDelay: 0 } });
    let calls = 0;
    const read = new QueryObserver(client, {
      queryKey: ["retry-read"],
      queryFn: async () => {
        calls += 1;
        if (calls === 1) throw new ApiError({ status: 0, code: "NETWORK_ERROR" });
        return "ok";
      },
    });

    const result = await read.refetch();
    expect(result.data).toBe("ok");
    expect(calls).toBe(2);
  });
});
