import { lazy, type ComponentProps, type ComponentType, type LazyExoticComponent } from "react";

/** A route screen fetched on first use (#1170), with `preload` for links and the matched address. */
export type LazyScreen<Props extends object = object> = LazyExoticComponent<ComponentType<Props>> & {
  preload: () => Promise<unknown>;
};

const screens: LazyScreen[] = [];

/** Tests replace `reload`; jsdom cannot reload. */
export const page = { reload: () => window.location.reload() };

const RELOAD_KEY = "scene:chunk-reload";
/** A second failure this soon after a reload is not a stale page: show the error instead of looping. */
const RELOAD_GUARD_MS = 30_000;

/**
 * `lazyScreen(() => import("../components/EventList"), "EventList")` keeps the components' named exports.
 * Rendering is the only path that may reload: when a deploy has removed the chunk an older page asks for,
 * the page reloads once to get the new `index.html`. `preload` failures (hover, the matched address) are
 * dropped so the next try fetches again. A screen whose code has already arrived renders at once, without
 * the loading screen.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any screen's own props
export function lazyScreen<Module extends Record<Name, ComponentType<any>>, Name extends keyof Module & string>(
  load: () => Promise<Module>,
  name: Name,
): LazyScreen<ComponentProps<Module[Name]>> {
  type Props = ComponentProps<Module[Name]>;
  type Loaded = { default: ComponentType<Props> };
  let pending: Promise<Loaded> | undefined;
  let loaded: Loaded | undefined;
  const preload = () => {
    pending ??= load().then(
      (module) => (loaded = { default: module[name] }),
      (error: unknown) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  };
  // React reads a thenable that has already settled without suspending (a resolved Promise still would).
  const screen = lazy(() => (loaded ? settled(loaded) : reloadOnFailure(preload))) as LazyScreen<Props>;
  screen.preload = preload;
  screens.push(screen as unknown as LazyScreen);
  return screen;
}

function settled<T>(value: T): Promise<T> {
  const thenable = { then: (onFulfilled?: (value: T) => unknown) => void onFulfilled?.(value) };
  return thenable as unknown as Promise<T>;
}

/** Fetches every screen; the unit tests use it so a screen shows right after a click, as before #1170. */
export function preloadAllScreens(): Promise<unknown> {
  return Promise.all(screens.map((screen) => screen.preload()));
}

/** A screen's code could not be fetched even after the reload (or without one); see `ScreenOutlet`. */
export class ScreenLoadError extends Error {
  constructor(cause: unknown) {
    super("screen code could not be loaded", { cause });
    this.name = "ScreenLoadError";
  }
}

export async function reloadOnFailure<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!reloadOnce()) throw new ScreenLoadError(error);
    // The page is going away; keep the loading screen until it does.
    return new Promise<T>(() => undefined);
  }
}

function reloadOnce(): boolean {
  const now = Date.now();
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY)) || 0;
    if (now - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    // Without storage there is no guard against a reload loop.
    return false;
  }
  page.reload();
  return true;
}
