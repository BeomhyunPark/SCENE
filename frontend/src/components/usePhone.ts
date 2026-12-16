import { useEffect, useState } from "react";

const PHONE_QUERY = "(max-width: 640px)";

/** 휴대폰 너비인가. jsdom에는 matchMedia가 없어 false(작은 창)이다. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => (typeof window.matchMedia === "function" ? window.matchMedia(PHONE_QUERY).matches : false));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }, []);
  return phone;
}
