import { featuresOf } from "./handlers/events";
import { checkInCandidates, submittedApplicationIdOf } from "./participantStore";

/**
 * 회비 (DEC-132), shaped like FeeService: event settings with a version, one row per person once touched,
 * SUBMITTED people only. `updates.fee` is the settings version plus the person's own version.
 */
type Settings = { amount: number | null; guide: string | null; dueDate: string | null; version: number };
type Payment = {
  paid: boolean;
  customAmount: number | null;
  paidAt: string | null;
  /** Display name of who confirmed. */
  confirmedBy: string | null;
  memo: string | null;
  version: number;
};

const settings = new Map<string, Settings>();
const payments = new Map<string, Payment>();
const EMPTY: Settings = { amount: null, guide: null, dueDate: null, version: 0 };

export function resetFeeStore(): void {
  settings.clear();
  payments.clear();
}

export function feeSettingsOf(eventId: string): Settings {
  return settings.get(eventId) ?? EMPTY;
}

function paymentOf(eventId: string, participantId: string): Payment | undefined {
  return payments.get(`${eventId}|${participantId}`);
}

export function feePeople(eventId: string) {
  const amount = feeSettingsOf(eventId).amount;
  return checkInCandidates(eventId)
    .map((person) => {
      const row = paymentOf(eventId, person.participantId);
      return {
        participantId: person.participantId,
        applicationId: submittedApplicationIdOf(eventId, person.participantId) ?? "",
        name: person.name,
        cohort: person.cohort,
        amount: row?.customAmount ?? amount,
        customAmount: row?.customAmount ?? null,
        paid: row?.paid ?? false,
        paidAt: row?.paidAt ?? null,
        confirmedByName: row?.confirmedBy ?? null,
        memo: row?.memo ?? null,
        version: row?.version ?? 0,
      };
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function saveFeeSettings(
  eventId: string,
  values: { amount: number | null; guide: string | null; dueDate: string | null },
): Settings {
  const current = feeSettingsOf(eventId);
  if (current.amount === values.amount && current.guide === values.guide && current.dueDate === values.dueDate) return current;
  const next = { ...values, version: current.version + 1 };
  settings.set(eventId, next);
  return next;
}

export function saveFeePerson(
  eventId: string,
  participantId: string,
  actorName: string,
  change: { paid?: boolean; customAmount?: number | null; memo?: string | null },
): void {
  const key = `${eventId}|${participantId}`;
  const row = payments.get(key);
  const paid = change.paid ?? row?.paid ?? false;
  const paidChanged = paid !== (row?.paid ?? false);
  const next: Payment = {
    paid,
    customAmount: "customAmount" in change ? (change.customAmount ?? null) : (row?.customAmount ?? null),
    memo: "memo" in change ? (change.memo ?? null) : (row?.memo ?? null),
    paidAt: paid ? (paidChanged ? new Date().toISOString() : (row?.paidAt ?? null)) : null,
    confirmedBy: paid ? (paidChanged ? actorName : (row?.confirmedBy ?? null)) : null,
    version: (row?.version ?? 0) + 1,
  };
  if (row && row.paid === next.paid && row.customAmount === next.customAmount && row.memo === next.memo) return;
  payments.set(key, next);
}

/** `features.fees`: on, with an amount. */
export function feeCardOn(eventId: string): boolean {
  return featuresOf(eventId).includes("fees") && feeSettingsOf(eventId).amount !== null;
}

/** `updates.fee`, or undefined while nothing was saved. */
export function feeVersionOf(eventId: string, participantId: string): number | undefined {
  const stored = settings.get(eventId);
  if (!stored) return undefined;
  return stored.version + (paymentOf(eventId, participantId)?.version ?? 0);
}

/**
 * Mock-click seam for screenshots: an amount and 입금 안내, and every third person confirmed, one with a
 * discount (`window.sceneMock.fees.seedDemoFees(eventId, "이름")`).
 */
export function seedDemoFees(eventId: string, actorName: string): void {
  saveFeeSettings(eventId, { amount: 150000, guide: "국민은행 123456-01-234567 예금주 사랑의교회", dueDate: "2027-02-15" });
  feePeople(eventId).forEach((person, index) => {
    if (index % 3 === 0) saveFeePerson(eventId, person.participantId, actorName, { paid: true });
    if (index === 1) saveFeePerson(eventId, person.participantId, actorName, { customAmount: 100000, memo: "형제 할인" });
  });
}
