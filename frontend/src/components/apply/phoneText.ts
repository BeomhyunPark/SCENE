import { normalizeKoreanPhone } from "../../api/koreanPhone";

/**
 * What a 전화번호 box holds while someone types: digits only, hyphenated as a Korean number.
 * A number from abroad starts with "+" and keeps its own spacing.
 */
export function formatPhoneInput(raw: string): string {
  if (raw.trimStart().startsWith("+")) return keepPhoneCharacters(raw);
  const digits = raw.replace(/\D/g, "");
  const [head, longest] = digits.startsWith("02")
    ? [2, 10]
    : /^1[568]/.test(digits)
      ? [4, 8]
      : /^050[2-8]/.test(digits)
        ? [4, 12]
        : [3, 11];
  // Too long to be a number: left as typed, so the check asks for it to be fixed.
  if (digits.length > longest) return digits;
  if (digits.length <= head) return digits;
  const rest = digits.slice(head);
  if (head === 4 && longest === 8) return `${digits.slice(0, 4)}-${rest}`;
  // 010 and 070 are always 3-4-4; the others split 3-4 until the last digit makes it 4-4.
  const alwaysFour = digits.startsWith("010") || digits.startsWith("070");
  const middle = alwaysFour || rest.length > 7 ? 4 : 3;
  if (rest.length <= middle) return `${digits.slice(0, head)}-${rest}`;
  return `${digits.slice(0, head)}-${rest.slice(0, middle)}-${rest.slice(middle)}`;
}

/** Drops what can never be part of a number, without moving the hyphens. */
export function keepPhoneCharacters(raw: string): string {
  return raw.replace(/[^\d+\- ]/g, "");
}

/** A Korean number, or "+" followed by 8–15 digits. */
export function isPhoneNumber(text: string): boolean {
  if (text.startsWith("+")) return /^\+[\d\- ]+$/.test(text) && /^\d{8,15}$/.test(text.replace(/\D/g, ""));
  return normalizeKoreanPhone(text) !== null;
}
