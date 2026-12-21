import { useEffect } from "react";

/**
 * Glass for the dark screens' floating surfaces (glass.css). Chromium can bend what is behind a
 * surface through an SVG filter (`backdrop-filter: url(#scene-glass)`); other browsers ignore that
 * and keep a plain blur, so the filter is only switched on where the engine is Chromium.
 *
 * The filter follows the Figma Glass effect: a soft, low-frequency ripple (refraction), each colour
 * channel moved a little differently (dispersion), then a light blur (frost).
 */
export function GlassFilter() {
  useEffect(() => {
    if (!isChromium()) return;
    const root = document.documentElement;
    root.setAttribute("data-glass", "refract");
    return () => root.removeAttribute("data-glass");
  }, []);

  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0 }}>
      <filter id="scene-glass" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="3" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="46" xChannelSelector="R" yChannelSelector="G" result="shiftRed" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="40" xChannelSelector="R" yChannelSelector="G" result="shiftGreen" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="34" xChannelSelector="R" yChannelSelector="G" result="shiftBlue" />
        <feColorMatrix in="shiftRed" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
        <feColorMatrix in="shiftGreen" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green" />
        <feColorMatrix in="shiftBlue" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue" />
        <feBlend in="red" in2="green" mode="screen" result="redGreen" />
        <feBlend in="redGreen" in2="blue" mode="screen" result="split" />
        <feGaussianBlur in="split" stdDeviation="5" />
      </filter>
      {/* 창·서랍처럼 큰 면: 같은 굴절에 색 나눔(분산)만 뺀다. 변위를 세 번 하면 조장 정하기처럼 긴 창이 버벅인다. */}
      <filter id="scene-glass-large" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="3" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="40" xChannelSelector="R" yChannelSelector="G" result="shift" />
        <feGaussianBlur in="shift" stdDeviation="5" />
      </filter>
    </svg>
  );
}

function isChromium(): boolean {
  const data = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData;
  return Boolean(data?.brands?.some((entry) => entry.brand === "Chromium"));
}
