import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../../mocks/server";
import { PushSwitch } from "./PushSwitch";

const KEY = "BPpROKqr1pZN7efd4L8oxXUDZFJqXe0dK0BzeGPxDVj9fr-RyXGSl67APidRrShs9waDi51yA5HNhU6Kvqx7_2Q";

type FakeSubscription = { endpoint: string; options: { applicationServerKey: ArrayBuffer | null }; toJSON: () => unknown; unsubscribe: () => Promise<boolean> };

/** A phone with the participant worker and push: `permission` as the browser would answer. */
function phone(permission: NotificationPermission) {
  let subscription: FakeSubscription | null = null;
  const subscribe = vi.fn(async (options: { applicationServerKey: Uint8Array }) => {
    if (permission === "default") permission = "granted";
    if (permission === "denied") throw new DOMException("denied", "NotAllowedError");
    subscription = {
      endpoint: "https://fcm.googleapis.com/fcm/send/test",
      options: { applicationServerKey: options.applicationServerKey.buffer as ArrayBuffer },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => {
        subscription = null;
        return true;
      },
    };
    return subscription;
  });
  const registration = { scope: "http://localhost/participate/", pushManager: { getSubscription: async () => subscription, subscribe } };
  vi.stubGlobal("PushManager", function PushManager() {});
  vi.stubGlobal("Notification", {
    get permission() {
      return permission;
    },
  });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => registration } });
  return { subscribe };
}

function renderSwitch() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PushSwitch />
    </QueryClientProvider>,
  );
}

function serverHasPush() {
  const saved: unknown[] = [];
  server.use(
    http.get("/api/v1/participant/push", () => HttpResponse.json({ available: true, publicKey: KEY })),
    http.put("/api/v1/participant/push-subscription", async ({ request }) => {
      saved.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return saved;
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("PushSwitch (D7)", () => {
  it("shows nothing when the server has no key", async () => {
    phone("default");
    server.use(http.get("/api/v1/participant/push", () => HttpResponse.json({ available: false, publicKey: null })));
    const { container } = renderSwitch();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.textContent).toBe("");
  });

  it("shows nothing on a phone without push (iOS not on the home screen)", async () => {
    serverHasPush();
    const { container } = renderSwitch();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.textContent).toBe("");
  });

  it("asks only when turned on, then saves the subscription", async () => {
    const { subscribe } = phone("default");
    const saved = serverHasPush();
    renderSwitch();
    const toggle = await screen.findByRole("switch", { name: "알림 받기" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(subscribe).not.toHaveBeenCalled();

    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByRole("switch", { name: "알림 받기" })).toHaveAttribute("aria-checked", "true"));
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subscribe.mock.calls[0][0]).toMatchObject({ userVisibleOnly: true });
    expect(saved).toEqual([{ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "p", auth: "a" } }]);
  });

  it("says where to allow it when the browser blocks notifications", async () => {
    phone("denied");
    serverHasPush();
    renderSwitch();
    expect(await screen.findByText("브라우저 설정에서 이 사이트의 알림을 허용해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "알림 받기" })).toBeDisabled();
  });
});
