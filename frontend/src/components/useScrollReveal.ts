import { useEffect, useRef } from "react";

/**
 * Plays each `[data-reveal]` block's entrance the first time it scrolls into view. Blocks are only
 * hidden once this adds `revealClass` to the root, so the page stays readable without
 * IntersectionObserver or with reduced motion.
 */
export function useScrollReveal(revealClass: string) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
    );
    node.classList.add(revealClass);
    for (const target of node.querySelectorAll("[data-reveal]:not(.is-in)")) observer.observe(target);
    return () => {
      observer.disconnect();
      node.classList.remove(revealClass);
    };
  }, [revealClass]);

  return root;
}
