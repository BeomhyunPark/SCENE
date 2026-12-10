import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { localEvent } from "../mocks/fixtures/seed";
import { server } from "../mocks/server";
import { GroupAutoAssign } from "./GroupAutoAssign";

const WAIT = { timeout: 4000 };

function open() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GroupAutoAssign ready running={false} disabled={false} onRun={() => {}} eventId={localEvent.eventId} />
    </QueryClientProvider>,
  );
}

describe("자동 편성 button (DEC-103)", () => {
  it("is the AI button \"AI로 자동 편성\" when the server has an AI key", async () => {
    server.use(http.get("/api/v1/operator/task-suggest", () => HttpResponse.json({ available: true })));
    open();
    const button = await screen.findByRole("button", { name: "AI로 자동 편성" }, WAIT);
    expect(button.querySelector(".scene-sparkle")).not.toBeNull();
    expect(button).toHaveClass("scene-ai-button");
  });

  it("is a plain \"자동 편성\" button without the sparkle when the AI is not available", async () => {
    server.use(http.get("/api/v1/operator/task-suggest", () => HttpResponse.json({ available: false })));
    open();
    const button = await screen.findByRole("button", { name: "자동 편성" }, WAIT);
    expect(button.querySelector(".scene-sparkle")).toBeNull();
    expect(button).not.toHaveClass("scene-ai-button");
    expect(screen.queryByRole("button", { name: "AI로 자동 편성" })).not.toBeInTheDocument();
  });
});
