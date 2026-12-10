/**
 * #986: PC install of the operator screens (Chrome/Edge "install app" as a separate window). Manifest
 * only, no service worker: current Chrome/Edge treat a manifest with icons, `start_url` and `display`
 * as installable. The manifest is linked only after login, from `RequireOperator`, so the public pages,
 * participant pages (`/participate/`, `/e/`) and their own manifest and worker are untouched.
 */
export const OPERATOR_MANIFEST_URL = "/operator.webmanifest";

/** Adds the operator manifest link unless the page already has one. Returns the undo function. */
export function addOperatorManifest(doc: Document = document): () => void {
  if (doc.querySelector('link[rel="manifest"]')) return () => undefined;
  const link = doc.createElement("link");
  link.setAttribute("rel", "manifest");
  link.setAttribute("href", OPERATOR_MANIFEST_URL);
  doc.head.appendChild(link);
  return () => link.remove();
}
