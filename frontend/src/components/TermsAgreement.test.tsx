import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { login } from "../api/session";
import { TERMS_VERSION } from "../api/spaces";
import { localSpace, localUsers } from "../mocks/fixtures/seed";
import { markTermsUnagreed, operatorRequests } from "../mocks/operatorStore";

vi.mock("../prototypeScreens", () => ({ prototypeScreensEnabled: () => false }));

const OWNER = localUsers[0].userId;
const ADMIN = localUsers[1].userId;
const CHECK = "이용약관·개인정보 처리 위탁 동의 (필수)";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("이용약관 agreement of an organization made before the terms (V82)", () => {
  it("asks its OWNER once and records the version the screen showed", async () => {
    markTermsUnagreed(localSpace.spaceId);
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/events");

    expect(await screen.findByRole("heading", { name: "이용약관에 동의해 주세요" })).toBeInTheDocument();
    const agree = screen.getByRole("button", { name: "동의하기" });
    expect(agree).toBeDisabled();
    expect(screen.getByRole("link", { name: "보기" })).toHaveAttribute("href", "/terms");
    fireEvent.click(screen.getByRole("checkbox", { name: CHECK }));
    fireEvent.click(agree);

    await waitFor(() => expect(screen.queryByRole("heading", { name: "이용약관에 동의해 주세요" })).toBeNull());
    expect(operatorRequests.find((request) => request.url.endsWith("/terms-agreement"))?.body).toEqual({
      version: TERMS_VERSION,
    });
  });

  it("does not ask an ADMIN; the organization's OWNER agrees for it", async () => {
    markTermsUnagreed(localSpace.spaceId);
    await login({ userId: ADMIN, email: "admin@example.com" });
    renderAt("/events");

    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "이용약관에 동의해 주세요" })).toBeNull();
  });

  it("does not ask an organization that already agreed", async () => {
    await login({ userId: OWNER, email: "owner@example.com" });
    renderAt("/events");

    expect(await screen.findByRole("heading", { level: 1, name: "행사" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "이용약관에 동의해 주세요" })).toBeNull();
  });
});

describe("public policy pages", () => {
  it("opens the terms without login, with the 위탁 clause and the contact", async () => {
    renderAt("/terms");
    expect(await screen.findByRole("heading", { level: 1, name: "이용약관" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "4. 개인정보 처리 위탁" })).toBeInTheDocument();
    expect(screen.getByText(/ste85170@gmail\.com/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "개인정보처리방침" })).toHaveAttribute("href", "/privacy");
  });

  it("names the privacy officer and every provider that receives data abroad", async () => {
    renderAt("/privacy");
    expect(await screen.findByRole("heading", { level: 1, name: "개인정보처리방침" })).toBeInTheDocument();
    expect(screen.getByText(/SCENE 개인정보 보호 담당: ste85170@gmail\.com/)).toBeInTheDocument();
    for (const provider of ["Anthropic, PBC", "Cloudflare, Inc.", "Google LLC"]) {
      expect(screen.getByText(new RegExp(provider.replace(/[.,]/g, "\\$&")))).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: "9. AI 기능에 보내는 정보와 보내지 않는 정보" })).toBeInTheDocument();
  });
});
