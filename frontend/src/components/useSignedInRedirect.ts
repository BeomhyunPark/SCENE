import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { sessionAlive } from "../api/session";
import { seemsSignedIn } from "../api/signedInHint";

/** How long the page waits for the server before showing itself anyway. */
const WAIT_MS = 1500;

/**
 * A browser that signed in before (and whose session is still alive) goes straight to `to`.
 * True while that check runs, so the page can hold back instead of flashing.
 */
export function useSignedInRedirect(to: string, enabled = true): boolean {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(() => enabled && seemsSignedIn());

  useEffect(() => {
    if (!checking) return;
    let live = true;
    const timer = window.setTimeout(() => setChecking(false), WAIT_MS);
    void sessionAlive().then((alive) => {
      if (!live) return;
      if (alive) navigate(to, { replace: true });
      else setChecking(false);
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // Checked once per visit: the page's own state changes do not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return checking;
}
