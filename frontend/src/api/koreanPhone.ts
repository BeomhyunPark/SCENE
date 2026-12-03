/**
 * Korean phone numbers for an organization's contact (DEC-097, #584). Same rule as the server's
 * `KoreanPhoneNumbers`: hyphens and spaces are optional, the result is one hyphenated form.
 */
const AREA = "031|032|033|041|042|043|044|051|052|053|054|055|061|062|063|064";
const FORMS = [
  /^(010)(\d{4})(\d{4})$/,
  /^(01[16789])(\d{3,4})(\d{4})$/,
  /^(02)(\d{3,4})(\d{4})$/,
  new RegExp(`^(${AREA})(\\d{3,4})(\\d{4})$`),
  /^(070)(\d{4})(\d{4})$/,
  /^(050[2-8])(\d{3,4})(\d{4})$/,
  /^(1[568]\d{2})(\d{4})$/,
];

/** The hyphenated form, or null when it is not an accepted Korean phone number. */
export function normalizeKoreanPhone(raw: string): string | null {
  const digits = raw.trim().replace(/[- ]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  for (const form of FORMS) {
    const match = form.exec(digits);
    if (match) return match.slice(1).join("-");
  }
  return null;
}
