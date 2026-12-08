import { afterEach, describe, expect, it, vi } from "vitest";
import { addParticipantManifest, isParticipantPath, setUpParticipantPwa } from "./participantPwa";

function fakeServiceWorker(registrations: { scope: string; unregister: () => Promise<boolean> }[] = []) {
  const register = vi.fn(() => Promise.resolve({}));
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, getRegistrations: () => Promise.resolve(registrations) },
  });
  return register;
}

describe("participant PWA (B6 #549)", () => {
  afterEach(() => {
    document.head.querySelectorAll('link[rel="manifest"], link[rel="apple-touch-icon"], meta[name]').forEach((node) => node.remove());
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("treats only participant addresses as participant pages", () => {
    expect(isParticipantPath("/participate")).toBe(true);
    expect(isParticipantPath("/participate/event-1/schedule")).toBe(true);
    expect(isParticipantPath("/events/event-1")).toBe(false);
    expect(isParticipantPath("/participated")).toBe(false);
  });

  it("registers the worker for /participate/ and the short address /e/ only, in a production build", () => {
    const register = fakeServiceWorker();
    setUpParticipantPwa({ production: true, pathname: "/participate/event-1" });
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/participate/", updateViaCache: "none" });
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/e/", updateViaCache: "none" });
    expect(register).toHaveBeenCalledTimes(2);
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/manifest.webmanifest");
  });

  it("registers the worker from the short address too, without the home-screen manifest (#669)", () => {
    const register = fakeServiceWorker();
    setUpParticipantPwa({ production: true, pathname: "/e/K7Q2MX" });
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/e/", updateViaCache: "none" });
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/participate/", updateViaCache: "none" });
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
  });

  it("keeps the single iOS icon link that index.html already has (#778)", () => {
    const link = document.createElement("link");
    link.setAttribute("rel", "apple-touch-icon");
    link.setAttribute("href", "/icons/apple-touch-icon.png");
    document.head.appendChild(link);
    addParticipantManifest();
    expect(document.head.querySelectorAll('link[rel="apple-touch-icon"]')).toHaveLength(1);
    expect(document.head.querySelector('link[rel="manifest"]')).not.toBeNull();
  });

  it("gives operator pages no manifest and no worker", () => {
    const register = fakeServiceWorker();
    setUpParticipantPwa({ production: true, pathname: "/events/event-1" });
    expect(register).not.toHaveBeenCalled();
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull();
  });

  it("never registers on the dev server and removes a left-over participant worker, not the mock worker", async () => {
    const participant = { scope: "http://localhost:5173/participate/", unregister: vi.fn(() => Promise.resolve(true)) };
    const entry = { scope: "http://localhost:5173/e/", unregister: vi.fn(() => Promise.resolve(true)) };
    const mock = { scope: "http://localhost:5173/", unregister: vi.fn(() => Promise.resolve(true)) };
    const register = fakeServiceWorker([participant, entry, mock]);
    setUpParticipantPwa({ production: false, pathname: "/participate/event-1" });
    await vi.waitFor(() => expect(participant.unregister).toHaveBeenCalled());
    expect(entry.unregister).toHaveBeenCalled();
    expect(mock.unregister).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  it("adds the manifest once", () => {
    addParticipantManifest();
    addParticipantManifest();
    expect(document.head.querySelectorAll('link[rel="manifest"]')).toHaveLength(1);
  });
});
