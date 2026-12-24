import { POPULAR_ZONES, ZONE_PLACES, zonePlace, type ZonePlace } from "./zonePlaces";

/**
 * Finding a place however it is typed (#1415): "캄보디아", "캄보디어" (a slip), "캄보ㄷ" (half typed),
 * "ㅋㅂㄷㅇ" (first consonants), "zkaqhelek" (Korean typed with the keyboard still in English),
 * "cambodia", "프놈펜". Everything is compared as the keys a two-set Korean keyboard would press, so
 * a syllable still being composed matches like a finished one, and a slip of one key costs one edit.
 */

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

/** Each jamo as the keys of a two-set keyboard; double consonants and vowels as their parts. */
const KEYS: Record<string, string> = {
  ㄱ: "r", ㄲ: "R", ㄴ: "s", ㄷ: "e", ㄸ: "E", ㄹ: "f", ㅁ: "a", ㅂ: "q", ㅃ: "Q", ㅅ: "t", ㅆ: "T",
  ㅇ: "d", ㅈ: "w", ㅉ: "W", ㅊ: "c", ㅋ: "z", ㅌ: "x", ㅍ: "v", ㅎ: "g",
  ㅏ: "k", ㅐ: "o", ㅑ: "i", ㅒ: "O", ㅓ: "j", ㅔ: "p", ㅕ: "u", ㅖ: "P", ㅗ: "h", ㅘ: "hk", ㅙ: "ho",
  ㅚ: "hl", ㅛ: "y", ㅜ: "n", ㅝ: "nj", ㅞ: "np", ㅟ: "nl", ㅠ: "b", ㅡ: "m", ㅢ: "ml", ㅣ: "l",
  ㄳ: "rt", ㄵ: "sw", ㄶ: "sg", ㄺ: "fr", ㄻ: "fa", ㄼ: "fq", ㄽ: "ft", ㄾ: "fx", ㄿ: "fv", ㅀ: "fg", ㅄ: "qt",
};

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;

/** Lower case, no spaces or marks: "Phnom Penh" → "phnompenh", "동부·뉴욕" → "동부뉴욕". */
function compact(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s·.,'’\-()/]/g, "");
}

function hasHangul(text: string): boolean {
  return /[\u3131-\u318e\uac00-\ud7a3]/.test(text);
}

/** The keys that type `text`; letters that are not Korean stay as they are (lower case). */
export function keystrokes(text: string): string {
  let out = "";
  for (const char of compact(text)) {
    const code = char.charCodeAt(0);
    if (code >= HANGUL_FIRST && code <= HANGUL_LAST) {
      const index = code - HANGUL_FIRST;
      out += KEYS[CHO[Math.floor(index / 588)]] + KEYS[JUNG[Math.floor((index % 588) / 28)]];
      const jong = JONG[index % 28];
      if (jong) out += KEYS[jong];
    } else {
      out += KEYS[char] ?? char;
    }
  }
  return out;
}

/** "캄보디아" → "ㅋㅂㄷㅇ"; letters that are not syllables are left out. */
function initials(text: string): string {
  let out = "";
  for (const char of compact(text)) {
    const code = char.charCodeAt(0);
    if (code >= HANGUL_FIRST && code <= HANGUL_LAST) out += CHO[Math.floor((code - HANGUL_FIRST) / 588)];
  }
  return out;
}

const ONLY_CONSONANTS = /^[ㄱ-ㅎ]+$/;

/** Edits (insert, delete, change, or swap two neighbours) between a and b, giving up above `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before = new Array<number>(b.length + 1).fill(0);
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2] + 1);
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) return limit + 1;
    before = previous;
    previous = current;
  }
  return previous[b.length];
}

type Term = { keys: string; initials: string; korean: boolean; name: boolean };

/** `popular`: the country's first place in POPULAR_ZONES; `order`: the place's place in the list. */
type Entry = { place: ZonePlace; terms: Term[]; popular: number; order: number };

function term(text: string, name: boolean): Term {
  const korean = hasHangul(text);
  return { keys: korean ? keystrokes(text) : compact(text), initials: korean ? initials(text) : "", korean, name };
}

let entries: Entry[] | null = null;

function index(): Entry[] {
  if (entries) return entries;
  const countryRank = new Map<string, number>();
  POPULAR_ZONES.forEach((zone, rank) => {
    const country = zonePlace(zone)?.country;
    if (country && !countryRank.has(country)) countryRank.set(country, rank);
  });
  entries = ZONE_PLACES.map((place, order) => {
    const names = [place.country, place.label, ...(place.region ? [place.region] : [])];
    return {
      place,
      terms: [...names.map((text) => term(text, true)), ...place.words.map((text) => term(text, false))],
      popular: countryRank.get(place.country) ?? Number.POSITIVE_INFINITY,
      order,
    };
  });
  return entries;
}

/** How well one word fits what was typed, 0 when it does not. */
function fit(query: { keys: string; initials: string | null; latin: boolean }, word: Term): number {
  if (query.initials !== null) {
    if (!word.initials) return 0;
    if (word.initials === query.initials) return 85;
    if (word.initials.startsWith(query.initials)) return 75;
    return query.initials.length >= 2 && word.initials.includes(query.initials) ? 55 : 0;
  }
  // Korean typed as Korean only meets Korean words; Latin letters meet both (English, or Korean
  // typed with the keyboard left in English).
  if (!query.latin && !word.korean) return 0;
  const typed = query.keys;
  const keys = word.keys;
  if (keys === typed) return 100;
  if (keys.startsWith(typed)) return 90 - Math.min(10, keys.length - typed.length);
  if (typed.length >= 5 && word.korean === !query.latin && keys.includes(typed)) return 65;
  if (typed.length < 6) return 0;
  // A slip or two: about one edit per five keys, against the whole word or as much of it as was typed.
  const limit = typed.length < 9 ? 1 : typed.length < 13 ? 2 : 3;
  const distance = Math.min(editDistance(typed, keys, limit), editDistance(typed, keys.slice(0, typed.length), limit));
  return distance <= limit ? 60 - distance * 12 : 0;
}

/** Places that fit what was typed, best first; the usual places when nothing is typed. */
export function searchZonePlaces(text: string, limit = 40): ZonePlace[] {
  const typed = compact(text);
  if (!typed) {
    return POPULAR_ZONES.map((zone) => zonePlace(zone)).filter((place): place is ZonePlace => place !== null);
  }
  const query = {
    keys: keystrokes(typed),
    initials: ONLY_CONSONANTS.test(typed) ? typed : null,
    latin: !hasHangul(typed),
  };
  const scored: { entry: Entry; score: number }[] = [];
  for (const entry of index()) {
    let score = 0;
    for (const word of entry.terms) {
      const value = fit(query, word);
      if (value > 0) score = Math.max(score, value + (word.name ? 4 : 0));
    }
    if (score > 0) scored.push({ entry, score });
  }
  const collator = new Intl.Collator("ko");
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.popular - b.entry.popular ||
      collator.compare(a.entry.place.country, b.entry.place.country) ||
      a.entry.order - b.entry.order,
  );
  return scored.slice(0, limit).map(({ entry }) => entry.place);
}
