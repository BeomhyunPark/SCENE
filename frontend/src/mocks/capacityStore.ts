/**
 * 정원과 대기 (DEC-158), shaped like CapacityService: settings per event and the waiting line.
 * Waiting people keep their application in participantStore; `waitingIds` hides them from the
 * table and every count there, the way the server's WAITING status does.
 */
export type MockMethod = "FIRST_COME" | "LOTTERY" | "MANUAL";

type Settings = { seats: number; method: MockMethod; drawnAt: string | null; drawnBy: string | null; version: number };
type Waiting = {
  participantId: string;
  applicationId: string;
  name: string;
  appliedAt: string;
  familyKey: string;
  rank: number | null;
};

const settings = new Map<string, Settings>();
const lines = new Map<string, Waiting[]>();

export function resetCapacityStore(): void {
  settings.clear();
  lines.clear();
}

export function capacitySettings(eventId: string): Settings | null {
  return settings.get(eventId) ?? null;
}

export function waitingIds(eventId: string): Set<string> {
  return new Set((lines.get(eventId) ?? []).map((person) => person.participantId));
}

function beforeDraw(value: Settings): boolean {
  return value.method === "LOTTERY" && value.drawnAt === null;
}

function automatic(value: Settings): boolean {
  return value.method === "FIRST_COME" || (value.method === "LOTTERY" && value.drawnAt !== null);
}

function line(eventId: string): Waiting[] {
  const list = lines.get(eventId) ?? [];
  lines.set(eventId, list);
  return list;
}

function ordered(eventId: string): Waiting[] {
  return [...line(eventId)].sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.appliedAt.localeCompare(b.appliedAt);
  });
}

function maxRank(eventId: string): number {
  return line(eventId).reduce((max, person) => Math.max(max, person.rank ?? 0), 0);
}

/** null without seats; else what a new applicant would get before submitting. */
export function admissionOf(eventId: string, confirmed: number): "WAIT" | "LOTTERY" | "MANUAL" | null {
  const value = settings.get(eventId);
  if (!value) return null;
  if (value.method === "MANUAL") return "MANUAL";
  if (beforeDraw(value)) return "LOTTERY";
  return line(eventId).length > 0 || confirmed >= value.seats ? "WAIT" : null;
}

/** After a new application: true when it joined the line. */
export function admit(
  eventId: string,
  person: { participantId: string; applicationId: string; name: string; familyKey: string },
  confirmed: number,
): boolean {
  if (admissionOf(eventId, confirmed) === null) return false;
  const value = settings.get(eventId)!;
  line(eventId).push({
    ...person,
    appliedAt: new Date().toISOString(),
    rank: beforeDraw(value) ? null : maxRank(eventId) + 1,
  });
  return true;
}

/** Withdrawn while waiting: leaves the line. */
export function leaveLine(eventId: string, participantId: string): boolean {
  const list = line(eventId);
  const index = list.findIndex((person) => person.participantId === participantId);
  if (index < 0) return false;
  list.splice(index, 1);
  return true;
}

function seat(eventId: string, participantId: string): void {
  leaveLine(eventId, participantId);
}

function units(people: Waiting[]): Waiting[][] {
  const byKey = new Map<string, Waiting[]>();
  for (const person of people) {
    const unit = byKey.get(person.familyKey) ?? [];
    unit.push(person);
    byKey.set(person.familyKey, unit);
  }
  return [...byKey.values()];
}

/** Seats the next in line while they fit. */
export function fill(eventId: string, confirmed: number): void {
  const value = settings.get(eventId);
  if (!value || !automatic(value)) return;
  let free = value.seats - confirmed;
  for (const unit of units(ordered(eventId))) {
    if (unit.length > free) break;
    for (const person of unit) seat(eventId, person.participantId);
    free -= unit.length;
  }
}

export function saveCapacity(eventId: string, seats: number, method: MockMethod, confirmed: number): Settings {
  const stored = settings.get(eventId);
  const keepDraw = stored?.method === method;
  const next: Settings = {
    seats,
    method,
    drawnAt: keepDraw ? stored.drawnAt : null,
    drawnBy: keepDraw ? stored.drawnBy : null,
    version: (stored?.version ?? 0) + 1,
  };
  settings.set(eventId, next);
  if (!beforeDraw(next)) {
    let rank = maxRank(eventId);
    for (const person of ordered(eventId)) if (person.rank === null) person.rank = ++rank;
  }
  fill(eventId, confirmed);
  return next;
}

export function removeCapacity(eventId: string): void {
  settings.delete(eventId);
  lines.delete(eventId);
}

export function draw(eventId: string, by: string, confirmed: number): void {
  const value = settings.get(eventId)!;
  const families = units(line(eventId));
  for (let i = families.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [families[i], families[j]] = [families[j], families[i]];
  }
  let free = Math.max(0, value.seats - confirmed);
  let rank = 0;
  for (const family of families) {
    if (family.length <= free) {
      for (const person of family) seat(eventId, person.participantId);
      free -= family.length;
    } else {
      for (const person of family) person.rank = ++rank;
    }
  }
  settings.set(eventId, { ...value, drawnAt: new Date().toISOString(), drawnBy: by });
}

export function confirmSeat(eventId: string, participantId: string): boolean {
  return leaveLine(eventId, participantId);
}

export function waitingList(eventId: string) {
  const people = ordered(eventId);
  const sizes = new Map<string, number>();
  for (const person of people) sizes.set(person.familyKey, (sizes.get(person.familyKey) ?? 0) + 1);
  let place = 0;
  return people.map((person) => ({
    applicationId: person.applicationId,
    participantId: person.participantId,
    name: person.name,
    appliedAt: person.appliedAt,
    position: person.rank === null ? null : ++place,
    family: sizes.get(person.familyKey) ?? 1,
  }));
}

/** The seat a waiting participant sees, or null when they hold one. */
export function seatOf(eventId: string, participantId: string) {
  const value = settings.get(eventId);
  if (!value) return null;
  let place = 0;
  for (const person of ordered(eventId)) {
    if (person.rank !== null) place++;
    if (person.participantId === participantId) {
      return {
        status: "WAITING",
        method: value.method,
        beforeDraw: beforeDraw(value),
        position: person.rank === null || value.method === "MANUAL" ? null : place,
      };
    }
  }
  return null;
}

export function stateOf(eventId: string, confirmed: number) {
  const value = settings.get(eventId);
  return {
    settings: value
      ? {
          seats: value.seats,
          method: value.method,
          draw: value.drawnAt ? { drawnAt: value.drawnAt, drawnBy: value.drawnBy } : null,
          version: value.version,
        }
      : null,
    confirmed,
    waiting: line(eventId).length,
  };
}
