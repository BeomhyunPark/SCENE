/**
 * Marks this browser as holding an operator session (#1215 keeps it for 400 days), so the landing and
 * /login ask the server only where someone signed in before. A stranger's visit makes no request.
 */
const HINT_KEY = "scene.operator.signedIn";

export function markSignedIn(): void {
  try {
    localStorage.setItem(HINT_KEY, "1");
  } catch {
    // Private mode: the landing stays the landing.
  }
}

export function clearSignedIn(): void {
  try {
    localStorage.removeItem(HINT_KEY);
  } catch {
    // Nothing kept.
  }
}

export function seemsSignedIn(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return false;
  }
}
