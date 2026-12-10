import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import type { ApplicationTable } from "../../api/applications";
import { createQueryClient } from "../../api/queryClient";
import { queryKeys } from "../../api/queryKeys";
import { EMPTY_SHEET } from "../../api/rosterSheet";
import { login } from "../../api/session";
import { localEvent, localUsers } from "../../mocks/fixtures/seed";
import { readRosterSheet } from "../../mocks/rosterSheetStore";
import { server } from "../../mocks/server";
import { useRosterSheet } from "./useRosterSheet";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const TABLE = { columns: [], rows: [], contactVisible: true } as unknown as ApplicationTable;

describe("useRosterSheet and the 20-second read (#1030)", () => {
  it("keeps a just-saved change when a read that started before the save answers after it", async () => {
    await login({ userId: OWNER });
    const client = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useRosterSheet({ eventId: EVENT, table: TABLE, mayWrite: true, findRow: () => undefined }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    // The poll reads the stored sheet now and answers only when let go.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let read = false;
    server.use(
      http.get("/api/v1/operator/events/:eventId/roster-sheet", async () => {
        const before = readRosterSheet(EVENT, OWNER);
        read = true;
        await held;
        return HttpResponse.json(before);
      }),
    );
    void client.refetchQueries({ queryKey: queryKeys.rosterSheet(EVENT) });
    await waitFor(() => expect(read).toBe(true));

    act(() => {
      result.current.addColumn(null, "입금");
    });
    await waitFor(() => expect(result.current.saving).toBe(false));
    expect(result.current.doc.columns.map((column) => column.label)).toContain("입금");

    release();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.doc.columns.map((column) => column.label)).toContain("입금");
  });

  it("shows the empty sheet the server reads after a privacy cleanup cleared it, even though its version is lower", async () => {
    await login({ userId: OWNER });
    const client = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useRosterSheet({ eventId: EVENT, table: TABLE, mayWrite: true, findRow: () => undefined }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.addColumn(null, "메모");
    });
    await waitFor(() => expect(result.current.saving).toBe(false));
    expect(result.current.doc.columns.map((column) => column.label)).toContain("메모");

    // The cleanup removes the stored sheet: the next read is the empty sheet at version 0.
    server.use(http.get("/api/v1/operator/events/:eventId/roster-sheet", () => HttpResponse.json(EMPTY_SHEET)));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["events", EVENT] });
    });
    await waitFor(() => expect(result.current.doc.columns).toHaveLength(0));
  });
});
