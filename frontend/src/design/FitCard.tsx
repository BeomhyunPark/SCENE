import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const PX_PER_MM = 96 / 25.4;

/** 실제 크기(mm)로 그리는 카드를 놓인 폭에 맞춰 줄여 보인다. */
export function FitCard({ card, children }: { card: { widthMm: number; heightMm: number }; children: ReactNode }) {
  const frame = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setScale(element.clientWidth / (card.widthMm * PX_PER_MM) || 0.5);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [card.widthMm]);
  return (
    <div ref={frame} className="ed__card" style={{ aspectRatio: `${card.widthMm} / ${card.heightMm}` }}>
      <div style={{ width: `${card.widthMm}mm`, transform: `scale(${scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}
