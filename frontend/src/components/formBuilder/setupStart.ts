import type { EventFeature } from "../../api/eventFeatures";
import { eventKind } from "../../api/eventKinds";
import type { EventType } from "../../api/events";
import { setupColumns, type FormSetup } from "../../api/forms";
import { fitSchedule } from "./fitSchedule";

/** What the card needs to know about the event to start a setup and to pick its sections (#1297). */
export type SetupScope = { eventType: EventType | null; features: ReadonlySet<EventFeature> };

/** The kind asks who is not sleeping there: always, or only while 숙소 is on. */
export function asksLodging({ eventType, features }: SetupScope): boolean {
  const kind = eventKind(eventType);
  // Everyone on a trip abroad sleeps where the trip does (#1384).
  if (kind.abroad) return false;
  return kind.form.lodging === "ALWAYS" || features.has("rooms");
}

/** The kind asks 구분 (#1303), or this form already has it on. */
export function asksRoles({ eventType }: SetupScope, setup: FormSetup): boolean {
  return eventKind(eventType).form.roles || setup.roles === true;
}

/** The kind takes partial attendance. Choosing days needs more than one (#1384). */
function takesPartial(eventType: EventType | null, days: number): boolean {
  const way = eventKind(eventType).form.attendance;
  return way !== "NONE" && !(way === "DAYS" && days <= 1);
}

/**
 * The card shows 참석 방식 (#1328): the kind takes partial attendance, or this form already asks it,
 * so the operator can still turn it off.
 */
export function asksAttendance({ eventType }: SetupScope, setup: FormSetup): boolean {
  return takesPartial(eventType, setup.schedule.length) || setup.attendance.partial || setup.attendance.worshipOnly;
}

/**
 * The card shows 일차별 식사·집회 (#1328): someone may attend only some slots, or 식수 is on.
 * Otherwise everyone attends every slot and nothing reads the cells, so the table stays out (its
 * values are kept) and the server puts no meal item on the schedule: `MealSlots.dayTableAsked`.
 */
export function asksDayTable({ features }: SetupScope, setup: FormSetup): boolean {
  return features.has("meals") || setup.attendance.partial || setup.attendance.worshipOnly;
}

/**
 * The mode partial attendance starts with (#1328): the kind's way, or RANGE for a kind without one.
 * Only a new setup, or turning 부분 참석 on before applications arrive, takes it.
 */
export function kindMode({ eventType }: SetupScope): FormSetup["attendance"]["mode"] {
  return eventKind(eventType).form.attendance === "DAYS" ? "DAYS" : "RANGE";
}

/** Most options one question lists, as the server allows. */
export const OPTIONS_MAX = 50;

/** The checked cells of the day table: the slots a partial attendee is asked about one by one. */
export function slotCount(setup: Pick<FormSetup, "schedule" | "columns">): number {
  const keys = setupColumns(setup).map((column) => column.key);
  return setup.schedule.reduce((sum, day) => sum + keys.filter((key) => day[key] === true).length, 0);
}

/**
 * The mode 부분 참석 takes when turned on (#1336): the kind's way, or the days when arrival and
 * departure would list more slots than a question holds.
 */
export function partialMode(scope: SetupScope, setup: Pick<FormSetup, "schedule" | "columns">): FormSetup["attendance"]["mode"] {
  const mode = kindMode(scope);
  return mode !== "DAYS" && slotCount(setup) > OPTIONS_MAX ? "DAYS" : mode;
}

/**
 * What would make the setup list more options than a question holds (#1336), or null when it fits:
 * the slots of arrival and departure or of slot by slot, or the days of a day-by-day form.
 */
export function overflow(setup: FormSetup): "slots" | "days" | null {
  const { partial, worshipOnly, mode } = setup.attendance;
  if (partial && mode === "DAYS") {
    const keys = setupColumns(setup).map((column) => column.key);
    return setup.schedule.filter((day) => keys.some((key) => day[key] === true)).length > OPTIONS_MAX ? "days" : null;
  }
  return (partial || worshipOnly) && slotCount(setup) > OPTIONS_MAX ? "slots" : null;
}

/** The kind asks how people travel: always, only while 차량 is on, or never. */
export function asksTransport({ eventType, features }: SetupScope): boolean {
  const transport = eventKind(eventType).form.transport;
  return transport === "ALWAYS" || (transport !== "NEVER" && features.has("rides"));
}

export function anyTransport(transport: FormSetup["transport"]): boolean {
  return transport.groupBus || transport.worshipShuttle || transport.car || transport.publicTransit || transport.support;
}

/**
 * The saved setup fitted to the event's days, or the starting point of the event's kind (#1297):
 * a setup the operator saved is never changed by the kind.
 */
export function initialSetup(saved: FormSetup | null, days: number, scope: SetupScope): FormSetup {
  const start = eventKind(scope.eventType).form;
  // A setup saved before the middle group and cell lists existed has none: free answers stay.
  // A setup saved before DEC-074 has no mode: it keeps asking slot by slot.
  if (saved) {
    const schedule = fitSchedule(saved.schedule, days, start.days, setupColumns(saved));
    // A setup saved before #324 has no partialByTime: it keeps showing vehicles as before.
    const attendance = {
      ...saved.attendance,
      mode: saved.attendance.mode ?? "SLOTS",
      // A setup saved before the commuter switch has none: keep it off there.
      noLodging: saved.attendance.noLodging ?? false,
    };
    const transport = { ...saved.transport, partialByTime: saved.transport.partialByTime ?? false };
    return {
      ...saved,
      middleGroups: saved.middleGroups ?? [],
      cells: saved.cells ?? [],
      attendance,
      schedule,
      transport,
    };
  }
  // A kind with its own columns checks every one of them each day (#1320).
  const columns = start.columns;
  const schedule = columns
    ? Array.from({ length: days }, () => Object.fromEntries(columns.map((column) => [column.key, true])))
    : fitSchedule(undefined, days, start.days);
  const partialWay = partialMode(scope, { schedule, columns: columns ? [...columns] : undefined });
  // #1336: an event of more than 50 days starts without partial attendance; no question lists its days.
  const fewDays = schedule.length <= OPTIONS_MAX;
  const travels = asksTransport(scope);
  // Children come with a parent: only the event's own bus is worth asking.
  const own = travels && start.transport !== "BUS_WITH_RIDES";
  return {
    gender: start.gender,
    middleGroup: false,
    cell: false,
    middleGroups: [],
    cells: [],
    attendance: {
      partial: takesPartial(scope.eventType, days) && start.partial && fewDays,
      worshipOnly: false,
      mode: partialWay,
      noLodging: asksLodging(scope),
    },
    schedule,
    transport: {
      groupBus: travels,
      worshipShuttle: false,
      car: own,
      publicTransit: own,
      support: false,
      partialByTime: travels,
    },
    // Left out unless the kind asks it, so a 수련회 setup is what it always was.
    ...(start.roles ? { roles: true } : {}),
    ...(columns ? { columns: columns.map((column) => ({ ...column })) } : {}),
    ...(start.units ? { middleGroupWord: start.units[0], cellWord: start.units[1] } : {}),
    ...(start.newcomer === false ? { newcomerOption: false } : {}),
  };
}
