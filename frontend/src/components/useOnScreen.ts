import { useEffect, useState } from "react";

/** Whether `element` is in the viewport. Without IntersectionObserver it counts as shown. */
export function useOnScreen(element: HTMLElement | null): boolean {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setShown(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return shown;
}
