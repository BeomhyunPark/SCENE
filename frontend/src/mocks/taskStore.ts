import type { ChecklistItem, TaskActions, TaskAssignee, TaskDetail, TaskListItem, TaskOutcome, TaskProgress, TaskStatus } from "../api/tasks";
import { eventById, isMemberOf } from "./operatorStore";
import { localEvent, localUsers } from "./fixtures/seed";
import { featuresOf } from "./handlers/events";

type Role = "OWNER" | "MANAGER" | "STAFF";

/** 팀 (#1273): `teamId` only on a STAFF in a team, `unassigned` on a STAFF not placed yet; neither is the 준비팀. */
type OperatorRow = {
  eventId: string;
  userId: string;
  displayName: string;
  role: Role;
  customName?: string | null;
  teamId?: string | null;
  unassigned?: boolean;
};

type ItemRow = {
  itemId: string;
  label: string;
  position: number;
  checked: boolean;
  checkedByUserId: string | null;
  checkedByDisplayName: string | null;
  checkedAt: string | null;
};

type TaskRow = {
  eventId: string;
  taskId: string;
  title: string;
  status: TaskStatus;
  version: number;
  /** #834: one 주 담당자 (may be empty after removal) and 부담당자 without the primary. */
  primaryUserId: string | null;
  secondaryUserIds: string[];
  completedByUserId: string | null;
  completedByDisplayName: string | null;
  completedAt: string | null;
  items: ItemRow[];
  startDate?: string | null;
  dueDate?: string | null;
  startTime?: string | null;
  dueTime?: string | null;
  description?: string | null;
  /** #1138: the one importance mark. */
  starred?: boolean;
  /** 팀 (#1273): absent or null is a 준비팀 task. */
  teamId?: string | null;
};

export type TaskFailure = {
  status: number;
  code: string;
  errors?: { field: string }[];
  reason?: string;
  task?: TaskProgress;
  eventStatus?: string;
};

const ROLES: Record<string, Role> = {
  [localUsers[0].userId]: "OWNER",
  [localUsers[1].userId]: "MANAGER",
  [localUsers[2].userId]: "STAFF",
};

let operators: OperatorRow[] = seedOperators();
let tasks: TaskRow[] = [seedChecklistTask()];
/** Per-operator overrides, keyed `eventId|userId`, as the event OWNER stored them (DEC-029, DEC-079). */
type Overrides = { grants: string[]; revokes: string[] };
let overrides = new Map<string, Overrides>();

/** Keys the server registers (Permission enum). Anything else is UNKNOWN_PERMISSION. */
const KNOWN_KEYS = [
  "EVENT_UPDATE", "EVENT_USER_READ", "PARTICIPANT_READ", "PARTICIPANT_CONTACT_READ", "PARTICIPANT_WRITE",
  "FORM_WRITE", "APPLICATION_READ", "APPLICATION_MANAGE", "TASK_WRITE", "SCHEDULE_WRITE", "NOTICE_WRITE",
  "FINANCE_READ", "FINANCE_WRITE", "GROUP_WRITE", "ROOM_WRITE", "RIDE_WRITE", "CLASS_WRITE", "CHECKIN_WRITE",
  "MISSION_WRITE", "GUARDIAN_WRITE", "GUARDIAN_CONTACT_READ", "PRIVACY_LOG_READ", "AUDIT_LOG_READ",
  "DATA_EXPORT", "EVENT_READ", "EVENT_LIFECYCLE", "EVENT_USER_MANAGE", "GROUP_SEPARATION_MANAGE",
];
const OWNER_ONLY = ["EVENT_LIFECYCLE", "EVENT_USER_MANAGE"];
/** DEC-125: OWNER by default; anyone else only by the OWNER's GRANT (Permission.grantOnly()). */
const GRANT_ONLY = ["GROUP_SEPARATION_MANAGE"];

export function resetTaskStore(): void {
  operators = seedOperators();
  tasks = [seedChecklistTask()];
  overrides = new Map();
}

/** Test seam: removes default keys from one operator's effective permissions. */
export function revokePermissions(eventId: string, userId: string, keys: string[]): void {
  const current = overrides.get(`${eventId}|${userId}`) ?? { grants: [], revokes: [] };
  overrides.set(`${eventId}|${userId}`, { grants: current.grants, revokes: keys });
}

/** Test seam: adds personal GRANTs to one operator. */
export function grantPermissions(eventId: string, userId: string, keys: string[]): void {
  const current = overrides.get(`${eventId}|${userId}`) ?? { grants: [], revokes: [] };
  overrides.set(`${eventId}|${userId}`, { grants: keys, revokes: current.revokes });
}

/**
 * PUT …/operators/{userId}/permissions in OperatorPermissionService#replace order: FORBIDDEN (not
 * the event OWNER), not an operator (404), body (400, UNKNOWN_PERMISSION / DUPLICATE_PERMISSION),
 * archived widening (409), then the 422 rules. A GRANT of a default key and a REVOKE of a key the
 * role does not have are dropped, like the server's normalize.
 */
export function replacePermissions(
  eventId: string,
  actorId: string,
  userId: string,
  body: unknown,
): ReturnType<typeof permissionsFor> {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
  if (actor?.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  const target = operators.find((row) => row.eventId === eventId && row.userId === userId);
  if (!target) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const input = body as { grants?: unknown; revokes?: unknown } | null;
  const grants = input?.grants;
  const revokeKeys = input?.revokes;
  if (!Array.isArray(grants)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "grants" }] };
  if (!Array.isArray(revokeKeys)) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "revokes" }] };
  const all = [...grants, ...revokeKeys];
  if (all.some((key) => typeof key !== "string" || !KNOWN_KEYS.includes(key))) {
    return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "grants" }] };
  }
  if (new Set(all).size !== all.length) return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "grants" }] };
  const stored = overrides.get(`${eventId}|${userId}`) ?? { grants: [], revokes: [] };
  const widens =
    (grants as string[]).some((key) => !stored.grants.includes(key)) ||
    stored.revokes.some((key) => !(revokeKeys as string[]).includes(key));
  if (eventById(eventId)?.lifecycleStatus === "ARCHIVED" && widens) return { status: 409, code: "EVENT_ARCHIVED" };
  if (target.role === "OWNER") return { status: 422, code: "PERMISSION_OWNER_NOT_OVERRIDABLE" };
  if ((grants as string[]).some((key) => OWNER_ONLY.includes(key))) return { status: 422, code: "PERMISSION_OWNER_ONLY" };
  if ((revokeKeys as string[]).includes("EVENT_READ")) return { status: 422, code: "PERMISSION_NOT_OVERRIDABLE" };
  const defaults = defaultsFor(target.role);
  overrides.set(`${eventId}|${userId}`, {
    grants: (grants as string[]).filter((key) => !defaults.includes(key)).sort(),
    revokes: (revokeKeys as string[]).filter((key) => defaults.includes(key)).sort(),
  });
  return permissionsFor(eventId, actorId, userId);
}

/** 팀 (#1273): the reader's team, null for the 준비팀. */
export function teamOfOperator(eventId: string, userId: string): string | null {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  return row?.role === "STAFF" ? (row.teamId ?? null) : null;
}

/** 미배정 (#1273): a STAFF the OWNER has not placed yet. */
export function isUnassigned(eventId: string, userId: string): boolean {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  return row?.role === "STAFF" && row.unassigned === true;
}

/** Where a body puts an operator, as the server's Placement.read. */
export type MockPlacement = { teamId: string | null; unassigned: boolean; role: string | null };

export function readPlacement(body: unknown, unassignedByDefault: boolean): MockPlacement | TaskFailure {
  const input = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const teamId = typeof input.teamId === "string" ? input.teamId : null;
  const unassigned = typeof input.unassigned === "boolean" ? input.unassigned : null;
  const role = typeof input.role === "string" ? input.role : null;
  if (teamId) {
    if (unassigned === true) return field("unassigned");
    if (role !== null && role !== "STAFF") return field("teamId");
    return { teamId, unassigned: false, role: "STAFF" };
  }
  if (unassigned === true || (unassigned === null && unassignedByDefault && role !== "MANAGER")) {
    if (role !== null && role !== "STAFF") return field("unassigned");
    return { teamId: null, unassigned: true, role: "STAFF" };
  }
  return { teamId: null, unassigned: false, role };
}

/** 미배정 keeps no override; a team gets the team's starting ones. */
export function placeOperator(eventId: string, userId: string, teamId: string | null, unassigned: boolean): OperatorRow | null {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  if (!row) return null;
  if (unassigned) {
    delete row.teamId;
    row.unassigned = true;
    overrides.delete(`${eventId}|${userId}`);
    return row;
  }
  delete row.unassigned;
  return setOperatorTeam(eventId, userId, teamId);
}

/** 팀 (#1273): puts a STAFF in a team with the team's starting overrides, or back in the 준비팀. */
export function setOperatorTeam(eventId: string, userId: string, teamId: string | null): OperatorRow | null {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  if (!row) return null;
  const before = teamOfOperator(eventId, userId);
  if (teamId) row.teamId = teamId;
  else delete row.teamId;
  const key = `${eventId}|${userId}`;
  const stored = overrides.get(key) ?? { grants: [], revokes: [] };
  const grants = stored.grants.filter((one) => one !== "TASK_WRITE");
  const revokes = stored.revokes.filter((one) => one !== "CHECKIN_WRITE");
  if (teamId) overrides.set(key, { grants: [...grants, "TASK_WRITE"].sort(), revokes: [...revokes, "CHECKIN_WRITE"].sort() });
  else if (before) overrides.set(key, { grants, revokes });
  return row;
}

/** 팀 (#1273): "방송팀 3/5" and the earliest past-due date of an open task. */
export function teamTaskSummary(eventId: string, teamId: string, today: string) {
  const own = tasks.filter((task) => task.eventId === eventId && task.teamId === teamId && task.status !== "CANCELLED");
  const late = own
    .filter((task) => (task.status === "TODO" || task.status === "DOING") && task.dueDate && task.dueDate < today)
    .map((task) => task.dueDate as string)
    .sort();
  return {
    done: own.filter((task) => task.status === "DONE").length,
    total: own.length,
    overdueSince: late[0] ?? null,
    members: operators.filter((row) => row.eventId === eventId && row.role === "STAFF" && row.teamId === teamId).length,
  };
}

/** 팀 (#1273): a team going away hands its tasks to the 준비팀. */
export function releaseTeamTasks(eventId: string, teamId: string): void {
  for (const task of tasks) if (task.eventId === eventId && task.teamId === teamId) task.teamId = null;
}

export function tasksFor(eventId: string, actorId: string, team?: string | null): TaskListItem[] | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const scope = teamOfOperator(eventId, actorId) ?? team ?? null;
  return tasks
    .filter((task) => task.eventId === eventId && (task.teamId ?? null) === scope)
    .sort((left, right) => left.taskId.localeCompare(right.taskId))
    .map((task) => toListItem(task));
}

export function taskDetail(eventId: string, taskId: string, actorId: string): TaskDetail | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const gate = open(eventId, actorId);
  if (gate) return gate;
  if (!sees(eventId, actorId, taskRow(eventId, taskId)!)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  return toDetail(taskRow(eventId, taskId)!, actorId, null);
}

export function createTask(
  eventId: string,
  actorId: string,
  body: Record<string, unknown>,
): TaskDetail | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const write = requireWrite(eventId, actorId);
  if (write) return write;
  const archived = archivedFailure(eventId, actorId, null);
  if (archived) return archived;
  if (typeof body.title !== "string") return field("title");
  const title = body.title.trim();
  if (title.length < 1 || title.length > 200) return field("title");
  if ("assigneeUserId" in body) return field("primaryAssigneeUserId");
  const primary = readPrimary(eventId, body.primaryAssigneeUserId);
  if (primary === undefined) return field("primaryAssigneeUserId");
  const read = readSecondaries(eventId, body.secondaryAssigneeUserIds);
  if (read === null) return field("secondaryAssigneeUserIds");
  const secondaries = read.filter((id) => id !== primary);
  if (!primary && secondaries.length > 0) return field("secondaryAssigneeUserIds");
  const dates = readDates(body, { startDate: null, dueDate: null, startTime: null, dueTime: null });
  if ("field" in dates) return field(dates.field);
  const description = "description" in body ? readDescription(body.description) : null;
  if (description === undefined) return field("description");
  if ("starred" in body && typeof body.starred !== "boolean") return field("starred");
  const starred = body.starred === true;
  const labels = readChecklist(body.checklist);
  if (labels === null) return field("checklist");
  const teamId = teamOfOperator(eventId, actorId) ?? (typeof body.teamId === "string" ? body.teamId : null);
  const task: TaskRow = {
    ...(teamId ? { teamId } : {}),
    ...dates,
    description,
    starred,
    eventId,
    taskId: crypto.randomUUID(),
    title,
    status: "TODO",
    version: 0,
    primaryUserId: primary,
    secondaryUserIds: secondaries,
    completedByUserId: null,
    completedByDisplayName: null,
    completedAt: null,
    items: labels.map((label, position) => ({
      itemId: crypto.randomUUID(),
      label,
      position,
      checked: false,
      checkedByUserId: null,
      checkedByDisplayName: null,
      checkedAt: null,
    })),
  };
  tasks.push(task);
  announce(task, { primary: null, secondaries: [] }, actorId);
  return toDetail(task, actorId, null);
}

/** `primaryAssigneeUserId` (#834): null/absent = none, an operator id, undefined = invalid. */
function readPrimary(eventId: string, value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" && operatorOn(eventId, value) ? value : undefined;
}

/** `secondaryAssigneeUserIds` (#834): up to 20 operators of the event, repeats once. null = invalid. */
function readSecondaries(eventId: string, value: unknown): string[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !operatorOn(eventId, entry)) return null;
    if (!ids.includes(entry)) ids.push(entry);
  }
  return ids;
}

type AssignedListener = (task: TaskRow, role: "primary" | "secondary", userIds: string[], actorId: string) => void;
const assignedListeners: AssignedListener[] = [];

/** The notification store hears who became an assignee (not the actor), like the server's TaskAssignNotices. */
export function onTaskAssigned(listener: AssignedListener): void {
  assignedListeners.push(listener);
}

/** New primary (also a promoted secondary) and new secondaries who were no assignee before; never the actor. */
function announce(task: TaskRow, before: { primary: string | null; secondaries: string[] }, actorId: string): void {
  const primary = task.primaryUserId && task.primaryUserId !== before.primary && task.primaryUserId !== actorId ? [task.primaryUserId] : [];
  const secondaries = task.secondaryUserIds.filter(
    (id) => !before.secondaries.includes(id) && id !== before.primary && id !== actorId,
  );
  for (const listener of assignedListeners) {
    if (primary.length > 0) listener(task, "primary", primary, actorId);
    if (secondaries.length > 0) listener(task, "secondary", secondaries, actorId);
  }
}

/** `POST /tasks` `checklist` (DEC-100): up to 20 labels of 1-200 characters, trimmed. null = invalid. */
function readChecklist(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const labels: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") return null;
    const label = entry.trim();
    if (label.length < 1 || label.length > 200) return null;
    labels.push(label);
  }
  return labels;
}

export function patchTask(
  eventId: string,
  taskId: string,
  actorId: string,
  body: Record<string, unknown>,
): TaskDetail | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const write = requireWrite(eventId, actorId);
  if (write) return write;
  const task = taskRow(eventId, taskId)!;
  if (!sees(eventId, actorId, task)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  const before = { ...task, secondaryUserIds: [...task.secondaryUserIds] };
  let assigneesChanged = false;
  // 팀 (#1273): only the 준비팀 moves a task; whoever is not in the new team leaves it.
  if ("teamId" in body && teamOfOperator(eventId, actorId) === null) {
    const next = typeof body.teamId === "string" ? body.teamId : null;
    if (next !== (task.teamId ?? null)) {
      task.teamId = next;
      task.version += 1;
      const inTeam = (userId: string) => teamOfOperator(eventId, userId) === next;
      if (task.primaryUserId && !inTeam(task.primaryUserId)) task.primaryUserId = null;
      task.secondaryUserIds = task.primaryUserId ? task.secondaryUserIds.filter(inTeam) : [];
    }
  }
  if ("title" in body) {
    if (typeof body.title !== "string") return field("title");
    const title = body.title.trim();
    if (title.length < 1 || title.length > 200) return field("title");
    task.title = title;
  }
  if ("assigneeUserId" in body) return field("primaryAssigneeUserId");
  if ("primaryAssigneeUserId" in body || "secondaryAssigneeUserIds" in body) {
    let primary = task.primaryUserId;
    if ("primaryAssigneeUserId" in body) {
      const read = readPrimary(eventId, body.primaryAssigneeUserId);
      if (read === undefined) return field("primaryAssigneeUserId");
      primary = read;
    }
    let secondaries = task.secondaryUserIds;
    if ("secondaryAssigneeUserIds" in body) {
      const read = readSecondaries(eventId, body.secondaryAssigneeUserIds);
      if (read === null) return field("secondaryAssigneeUserIds");
      secondaries = read;
    } else if ("primaryAssigneeUserId" in body && primary === null) {
      secondaries = [];
    }
    secondaries = secondaries.filter((id) => id !== primary);
    if (!primary && secondaries.length > 0) return field("secondaryAssigneeUserIds");
    const same =
      primary === task.primaryUserId &&
      secondaries.length === task.secondaryUserIds.length &&
      secondaries.every((id) => task.secondaryUserIds.includes(id));
    if (!same) {
      task.primaryUserId = primary;
      task.secondaryUserIds = secondaries;
      task.version += 1;
      assigneesChanged = true;
    }
  }
  if ("startDate" in body || "dueDate" in body || "startTime" in body || "dueTime" in body) {
    // Like the title: a date- or time-only change keeps the version (#475, #833).
    const dates = readDates(body, {
      startDate: task.startDate ?? null,
      dueDate: task.dueDate ?? null,
      startTime: task.startTime ?? null,
      dueTime: task.dueTime ?? null,
    });
    if ("field" in dates) return field(dates.field);
    Object.assign(task, dates);
  }
  if ("description" in body) {
    const description = readDescription(body.description);
    if (description === undefined) return field("description");
    task.description = description;
  }
  if ("starred" in body) {
    // #1138: like the title, the star keeps the version.
    if (typeof body.starred !== "boolean") return field("starred");
    task.starred = body.starred;
  }
  if ("status" in body) {
    if (body.status !== "CANCELLED") return field("status");
    if (task.status !== "CANCELLED") {
      task.status = "CANCELLED";
      task.version += 1;
    }
  }
  // #695/#740: like the server, a cancelled task is read-only. A request that changes nothing
  // (same-value cancel, same title) still succeeds; the server body carries only `reason`.
  if (before.status === "CANCELLED") {
    const changed =
      task.title !== before.title ||
      assigneesChanged ||
      task.startDate !== before.startDate ||
      task.dueDate !== before.dueDate ||
      task.startTime !== before.startTime ||
      task.dueTime !== before.dueTime ||
      (task.description ?? null) !== (before.description ?? null) ||
      (task.starred ?? false) !== (before.starred ?? false);
    if (changed) {
      Object.assign(task, before);
      return { status: 409, code: "INVALID_TASK_STATE", reason: "TASK_CANCELLED" };
    }
  }
  if (assigneesChanged) announce(task, { primary: before.primaryUserId, secondaries: before.secondaryUserIds }, actorId);
  return toDetail(task, actorId, null);
}

export function removeTask(eventId: string, taskId: string, actorId: string): null | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const write = requireWrite(eventId, actorId);
  if (write) return write;
  const task = taskRow(eventId, taskId)!;
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  tasks = tasks.filter((row) => row.taskId !== taskId);
  return null;
}

export function setChecked(
  eventId: string,
  taskId: string,
  itemId: string,
  actorId: string,
  checked: boolean,
): TaskProgress | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const task = taskRow(eventId, taskId)!;
  const item = task.items.find((row) => row.itemId === itemId);
  if (!item) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const progress = requireProgress(eventId, actorId, task);
  if (progress) return progress;
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  if (task.status === "DONE") return invalid(actorId, task, "TASK_DONE");
  if (task.status === "CANCELLED") return invalid(actorId, task, "TASK_CANCELLED");
  if (item.checked === checked) return toProgress(task, actorId, "NO_CHANGE");
  item.checked = checked;
  const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
  item.checkedByUserId = checked ? actorId : null;
  item.checkedByDisplayName = checked ? (actor?.displayName ?? null) : null;
  item.checkedAt = checked ? new Date().toISOString() : null;
  if (checked && task.status === "TODO") task.status = "DOING";
  task.version += 1;
  return toProgress(task, actorId, "UPDATED");
}

/** #999 label: 1-200 characters after trimming, like a `checklist` entry. null = invalid. */
function readLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length >= 1 && label.length <= 200 ? label : null;
}

/** Archived, then done, then cancelled, like a check (#999). */
function editBlocked(eventId: string, actorId: string, task: TaskRow): TaskFailure | null {
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  if (task.status === "DONE") return invalid(actorId, task, "TASK_DONE");
  if (task.status === "CANCELLED") return invalid(actorId, task, "TASK_CANCELLED");
  return null;
}

/** `POST …/items` (#999): TASK_WRITE or an assignee, up to 20 items, version +1. */
export function addItem(eventId: string, taskId: string, actorId: string, rawLabel: unknown): TaskProgress | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const task = taskRow(eventId, taskId)!;
  const gate = open(eventId, actorId) ?? requireProgress(eventId, actorId, task);
  if (gate) return gate;
  const label = readLabel(rawLabel);
  if (label === null) return field("label");
  const blocked = editBlocked(eventId, actorId, task);
  if (blocked) return blocked;
  if (task.items.length >= 20) return field("checklist");
  const position = task.items.reduce((max, item) => Math.max(max, item.position + 1), 0);
  task.items.push({
    itemId: crypto.randomUUID(),
    label,
    position,
    checked: false,
    checkedByUserId: null,
    checkedByDisplayName: null,
    checkedAt: null,
  });
  task.version += 1;
  return toProgress(task, actorId, "ADDED");
}

/** `PATCH …/items/{itemId}` (#999): same label is NO_CHANGE; the version stays. */
export function renameItem(
  eventId: string,
  taskId: string,
  itemId: string,
  actorId: string,
  rawLabel: unknown,
): TaskProgress | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const task = taskRow(eventId, taskId)!;
  const item = task.items.find((row) => row.itemId === itemId);
  if (!item) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = open(eventId, actorId) ?? requireProgress(eventId, actorId, task);
  if (gate) return gate;
  const label = readLabel(rawLabel);
  if (label === null) return field("label");
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  if (item.label === label) return toProgress(task, actorId, "NO_CHANGE");
  const blocked = editBlocked(eventId, actorId, task);
  if (blocked) return blocked;
  item.label = label;
  return toProgress(task, actorId, "UPDATED");
}

/** `DELETE …/items/{itemId}` (#999): checked or not, version +1, never completes the task. */
export function deleteItem(eventId: string, taskId: string, itemId: string, actorId: string): TaskProgress | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const task = taskRow(eventId, taskId)!;
  if (!task.items.some((row) => row.itemId === itemId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const gate = open(eventId, actorId) ?? requireProgress(eventId, actorId, task);
  if (gate) return gate;
  const blocked = editBlocked(eventId, actorId, task);
  if (blocked) return blocked;
  task.items = task.items.filter((row) => row.itemId !== itemId);
  task.version += 1;
  return toProgress(task, actorId, "DELETED");
}

export function completeTask(
  eventId: string,
  taskId: string,
  actorId: string,
  version: number | null,
): TaskProgress | TaskFailure {
  return finish(eventId, taskId, actorId, version, null, "complete");
}

export function reopenTask(
  eventId: string,
  taskId: string,
  actorId: string,
  version: number | null,
  reason: string | null,
): TaskProgress | TaskFailure {
  return finish(eventId, taskId, actorId, version, reason, "reopen");
}

export function operatorsFor(eventId: string, actorId: string): OperatorRow[] | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  // 팀 (#1273): a team STAFF lists their own team only.
  const team = teamOfOperator(eventId, actorId);
  return operators.filter((row) => row.eventId === eventId && (team === null || (row.role === "STAFF" && row.teamId === team)));
}

/** The signed-in operator's own name for this event (null clears it). Event name, else organization name, else Google name. */
export function renameOperator(eventId: string, userId: string, name: string | null, fallback: string): OperatorRow | null {
  const row = operators.find((candidate) => candidate.eventId === eventId && candidate.userId === userId);
  if (!row) return null;
  row.customName = name;
  row.displayName = name ?? fallback;
  return row;
}

/** Event role of one user, or null. Used by the invitation mock. */
/** User ids of the event's operators (#436 mock notification recipients). */
export function eventOperatorIds(eventId: string): string[] {
  return operators.filter((row) => row.eventId === eventId).map((row) => row.userId);
}

export function eventRoleOf(eventId: string, userId: string): Role | null {
  return operators.find((row) => row.eventId === eventId && row.userId === userId)?.role ?? null;
}

/** Invitation accept: adds the user once. An existing operator keeps their role. */
/** Event rows of one person in every space (#387). */
export function eventsOperatedBy(userId: string): { eventId: string; role: Role }[] {
  return operators.filter((row) => row.userId === userId).map((row) => ({ eventId: row.eventId, role: row.role }));
}

export function addOperator(eventId: string, userId: string, displayName: string, role: Role): void {
  if (operators.some((row) => row.eventId === eventId && row.userId === userId)) return;
  operators.push({ eventId, userId, displayName, role });
}

/**
 * Direct add by the event OWNER, in OperatorPermissionService#add order: FORBIDDEN, role,
 * EVENT_ARCHIVED, already an operator (VALIDATION_FAILED userId), then not an active member
 * (RESOURCE_NOT_FOUND).
 */
export function addOperatorByOwner(eventId: string, actorId: string, body: unknown): OperatorRow | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
  if (actor?.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  const input = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  if (typeof input.userId !== "string" || input.userId.length === 0) return field("userId");
  const teamsOn = featuresOf(eventId).includes("teams");
  const placement = readPlacement(body, teamsOn);
  if ("code" in placement) return placement;
  if (placement.unassigned && !teamsOn) return field("unassigned");
  const role = placement.teamId || placement.unassigned ? "STAFF" : input.role;
  if (role !== "OWNER" && role !== "MANAGER" && role !== "STAFF") return field("role");
  const event = eventById(eventId)!;
  if (event.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  if (operatorOn(eventId, input.userId)) return field("userId");
  if (!isMemberOf(event.spaceId, input.userId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const displayName = localUsers.find((user) => user.userId === input.userId)?.displayName ?? "";
  const row: OperatorRow = { eventId, userId: input.userId, displayName, role };
  operators.push(row);
  if (placement.teamId || placement.unassigned) placeOperator(eventId, input.userId, placement.teamId, placement.unassigned);
  return row;
}

/**
 * Role change by the event OWNER (#371), in OperatorPermissionService#changeOperatorRole order:
 * FORBIDDEN, not an operator (RESOURCE_NOT_FOUND), role (MANAGER or STAFF only), then
 * EVENT_ARCHIVED. Even the same role clears the person's individual permission rows.
 */
export function changeRoleByOwner(
  eventId: string,
  actorId: string,
  userId: string,
  body: unknown,
): OperatorRow | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
  if (actor?.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const input = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const role = input.role;
  if (role !== "MANAGER" && role !== "STAFF") return field("role");
  if (eventById(eventId)?.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  overrides.delete(`${eventId}|${userId}`);
  row.role = role;
  // 팀 (#1273): only a STAFF is in a team; one who stays starts again from the team's overrides.
  if (role !== "STAFF") {
    delete row.teamId;
    delete row.unassigned;
  } else if (row.teamId) setOperatorTeam(eventId, userId, row.teamId);
  return row;
}

/**
 * Removal by the event OWNER (#371), in OperatorPermissionService#remove order: FORBIDDEN, then not
 * an operator (RESOURCE_NOT_FOUND). Like the server, an archived event does not block it. Tasks the
 * person was assigned lose the assignee and bump their version; individual permissions go too.
 */
export function removeByOwner(eventId: string, actorId: string, userId: string): null | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
  if (actor?.role !== "OWNER") return { status: 403, code: "FORBIDDEN" };
  if (!operatorOn(eventId, userId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  for (const task of tasks) {
    if (task.eventId === eventId && (task.primaryUserId === userId || task.secondaryUserIds.includes(userId))) {
      // #834: the primary slot stays empty; the other assignees stay.
      if (task.primaryUserId === userId) task.primaryUserId = null;
      task.secondaryUserIds = task.secondaryUserIds.filter((id) => id !== userId);
      task.version += 1;
    }
  }
  overrides.delete(`${eventId}|${userId}`);
  operators = operators.filter((row) => !(row.eventId === eventId && row.userId === userId));
  return null;
}

export function permissionsFor(
  eventId: string,
  actorId: string,
  userId: string,
): { userId: string; role: Role; roleDefaults: string[]; overrides: { grants: string[]; revokes: string[] }; effective: string[] } | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === userId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const actor = operators.find((operator) => operator.eventId === eventId && operator.userId === actorId);
  if (actorId !== userId && actor?.role === "STAFF") return { status: 403, code: "FORBIDDEN" };
  const roleDefaults = defaultsFor(row.role);
  const stored = overrides.get(`${eventId}|${userId}`) ?? { grants: [], revokes: [] };
  const granted = row.role === "OWNER" ? [] : stored.grants.filter((key) => !OWNER_ONLY.includes(key));
  return {
    userId,
    role: row.role,
    roleDefaults,
    overrides: { grants: [...stored.grants], revokes: [...stored.revokes] },
    effective: [...roleDefaults.filter((key) => !stored.revokes.includes(key)), ...granted].sort(),
  };
}

function finish(
  eventId: string,
  taskId: string,
  actorId: string,
  version: number | null,
  reason: string | null,
  kind: "complete" | "reopen",
): TaskProgress | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const task = taskRow(eventId, taskId)!;
  const gate = open(eventId, actorId);
  if (gate) return gate;
  const progress = requireProgress(eventId, actorId, task);
  if (progress) return progress;
  if (version === null) return field("version");
  if (reason !== null && reason.length > 500) return field("reason");
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  if (kind === "complete" && task.status === "DONE") return toProgress(task, actorId, "ALREADY_DONE");
  if (kind === "reopen" && (task.status === "TODO" || task.status === "DOING")) {
    return toProgress(task, actorId, "ALREADY_OPEN");
  }
  if (task.version !== version) return conflict(actorId, task);
  if (task.status === "CANCELLED") return invalid(actorId, task, "TASK_CANCELLED");
  if (kind === "complete") {
    const counts = countsOf(task);
    if (counts.done !== counts.total) return invalid(actorId, task, "CHECKLIST_INCOMPLETE");
    const actor = operators.find((row) => row.eventId === eventId && row.userId === actorId);
    task.status = "DONE";
    task.version += 1;
    task.completedByUserId = actorId;
    task.completedByDisplayName = actor?.displayName ?? null;
    task.completedAt = new Date().toISOString();
    return toProgress(task, actorId, "COMPLETED");
  }
  task.status = "DOING";
  task.version += 1;
  task.completedByUserId = null;
  task.completedByDisplayName = null;
  task.completedAt = null;
  return toProgress(task, actorId, "REOPENED");
}

function open(eventId: string, actorId: string): TaskFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  ensureCreator(eventId, actorId);
  if (!operators.some((row) => row.eventId === eventId && row.userId === actorId)) {
    return { status: 403, code: "NOT_A_MEMBER" };
  }
  return null;
}

function ensureCreator(eventId: string, actorId: string): void {
  if (operators.some((row) => row.eventId === eventId)) return;
  const known = ROLES[actorId];
  if (!known) return;
  const user = localUsers.find((row) => row.userId === actorId);
  if (!user) return;
  operators.push({ eventId, userId: actorId, displayName: user.displayName, role: "OWNER" });
}

function requireWrite(eventId: string, actorId: string): TaskFailure | null {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === actorId);
  if (!row || !hasKey(row, "TASK_WRITE")) return { status: 403, code: "FORBIDDEN" };
  return null;
}

function requireProgress(eventId: string, actorId: string, task: TaskRow): TaskFailure | null {
  const row = operators.find((operator) => operator.eventId === eventId && operator.userId === actorId);
  const can = Boolean(row && (hasKey(row, "TASK_WRITE") || isAssignee(task, actorId)));
  if (!can) return { status: 403, code: "FORBIDDEN" };
  return null;
}

function archivedFailure(eventId: string, actorId: string, task: TaskRow | null): TaskFailure | null {
  const event = eventById(eventId);
  if (event?.lifecycleStatus !== "ARCHIVED") return null;
  return {
    status: 409,
    code: "EVENT_ARCHIVED",
    eventStatus: event.lifecycleStatus,
    task: task ? toProgress(task, actorId, null) : undefined,
  };
}

function missingTask(eventId: string, taskId: string): TaskFailure | null {
  if (!eventById(eventId) || !taskRow(eventId, taskId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  return null;
}

function conflict(actorId: string, task: TaskRow): TaskFailure {
  return { status: 409, code: "TASK_VERSION_CONFLICT", task: toProgress(task, actorId, null) };
}

function invalid(actorId: string, task: TaskRow, reason: string): TaskFailure {
  return { status: 409, code: "INVALID_TASK_STATE", reason, task: toProgress(task, actorId, null) };
}

function field(name: string): TaskFailure {
  return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: name }] };
}

/** 팀 (#1273): the 준비팀 sees every task, a team its own. */
function sees(eventId: string, actorId: string, task: TaskRow): boolean {
  const team = teamOfOperator(eventId, actorId);
  return team === null || (task.teamId ?? null) === team;
}

function taskRow(eventId: string, taskId: string): TaskRow | undefined {
  return tasks.find((task) => task.eventId === eventId && task.taskId === taskId);
}

function operatorOn(eventId: string, userId: string): boolean {
  return operators.some((row) => row.eventId === eventId && row.userId === userId);
}

function hasKey(row: OperatorRow, key: string): boolean {
  const effective = permissionsFor(row.eventId, row.userId, row.userId);
  return "effective" in effective && effective.effective.includes(key);
}

function defaultsFor(role: Role): string[] {
  // Mirrors the server RoleDefaults (DEC-079 Follow-up 2026-11-20). OWNER has every event key.
  // MANAGER has every key but the OWNER-only and grant-only ones (DEC-125). STAFF reads and checks in (DEC-071).
  if (role === "OWNER") return [...KNOWN_KEYS].sort();
  if (role === "MANAGER") return KNOWN_KEYS.filter((key) => !OWNER_ONLY.includes(key) && !GRANT_ONLY.includes(key)).sort();
  return ["CHECKIN_WRITE", "EVENT_READ"];
}

function countsOf(task: TaskRow): { done: number; total: number } {
  return { done: task.items.filter((item) => item.checked).length, total: task.items.length };
}

function actionsFor(task: TaskRow, actorId: string): TaskActions {
  const event = eventById(task.eventId);
  const row = operators.find((operator) => operator.eventId === task.eventId && operator.userId === actorId);
  const canWrite = Boolean(row && (hasKey(row, "TASK_WRITE") || isAssignee(task, actorId)));
  const archived = event?.lifecycleStatus === "ARCHIVED";
  const cancelled = task.status === "CANCELLED";
  const done = task.status === "DONE";
  const counts = countsOf(task);
  const complete = counts.done === counts.total;
  let blockedReason: TaskActions["blockedReason"] = null;
  if (!canWrite) blockedReason = "FORBIDDEN";
  else if (archived) blockedReason = "EVENT_ARCHIVED";
  else if (cancelled) blockedReason = "TASK_CANCELLED";
  else if (done) blockedReason = "TASK_DONE";
  else if (!complete) blockedReason = "CHECKLIST_INCOMPLETE";
  return {
    canCheck: canWrite && !archived && !cancelled && !done,
    canComplete: canWrite && !archived && !cancelled && !done && complete,
    canReopen: canWrite && !archived && done,
    blockedReason,
  };
}

function display(eventId: string, userId: string | null): string | null {
  if (!userId) return null;
  return operators.find((row) => row.eventId === eventId && row.userId === userId)?.displayName ?? null;
}

/** An operator's display name on the event, for mock notification text. */
export function operatorName(eventId: string, userId: string): string | null {
  return display(eventId, userId);
}

function isAssignee(task: TaskRow, userId: string): boolean {
  return task.primaryUserId === userId || task.secondaryUserIds.includes(userId);
}

/** The primary first, then 부담당자 by name, like the server's `assignees` (#834). */
function assigneesOf(task: TaskRow): TaskAssignee[] {
  const secondaries = task.secondaryUserIds
    .map((userId) => ({ userId, displayName: display(task.eventId, userId) ?? "", primary: false }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.userId.localeCompare(b.userId));
  return task.primaryUserId
    ? [{ userId: task.primaryUserId, displayName: display(task.eventId, task.primaryUserId) ?? "", primary: true }, ...secondaries]
    : secondaries;
}

function toItems(task: TaskRow): ChecklistItem[] {
  return task.items.map((item) => ({ ...item }));
}

function toProgress(task: TaskRow, actorId: string, outcome: TaskOutcome): TaskProgress {
  const counts = countsOf(task);
  return {
    taskId: task.taskId,
    status: task.status,
    version: task.version,
    checklist: { ...counts, items: toItems(task) },
    assignees: assigneesOf(task),
    completedByUserId: task.completedByUserId,
    completedByDisplayName: task.completedByDisplayName,
    completedAt: task.completedAt,
    actions: actionsFor(task, actorId),
    outcome,
  };
}

function toDetail(task: TaskRow, actorId: string, outcome: TaskOutcome): TaskDetail {
  return {
    ...toProgress(task, actorId, outcome),
    title: task.title,
    startDate: task.startDate ?? null,
    dueDate: task.dueDate ?? null,
    startTime: task.startTime ?? null,
    dueTime: task.dueTime ?? null,
    description: task.description ?? null,
    starred: task.starred ?? false,
    ...(task.teamId !== undefined ? { teamId: task.teamId } : {}),
  };
}

/** `description` as the server reads it: trimmed, at most 2000 characters, blank or null = none. undefined = invalid. */
function readDescription(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (text.length > 2000) return undefined;
  return text === "" ? null : text;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const STEP_TIME = /^([01]\d|2[0-3]):[0-5]0$/;

type Schedule = { startDate: string | null; dueDate: string | null; startTime: string | null; dueTime: string | null };

/**
 * Dates and times as the server reads them (#475, #833): present null clears; a start needs a due on or
 * after it; a time is "HH:mm" on a 10-minute step and needs its date; a cleared date takes its time with
 * it unless the time is sent; on one day the start time is not after the due time.
 */
function readDates(body: Record<string, unknown>, current: Schedule): Schedule | { field: string } {
  const next = { ...current };
  for (const key of ["startDate", "dueDate"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) next[key] = null;
    else if (typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))) next[key] = value;
    else return { field: key };
  }
  for (const key of ["startTime", "dueTime"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) next[key] = null;
    else if (typeof value === "string" && STEP_TIME.test(value)) next[key] = value;
    else return { field: key };
  }
  if (next.startDate === null && !("startTime" in body)) next.startTime = null;
  if (next.dueDate === null && !("dueTime" in body)) next.dueTime = null;
  // The server names dueDate for both (TaskCommandService.requireDateRange).
  if (next.startDate !== null && (next.dueDate === null || next.startDate > next.dueDate)) return { field: "dueDate" };
  if (next.startTime !== null && next.startDate === null) return { field: "startTime" };
  if (next.dueTime !== null && next.dueDate === null) return { field: "dueTime" };
  if (next.startTime !== null && next.dueTime !== null && next.startDate === next.dueDate && next.startTime > next.dueTime) {
    return { field: "dueTime" };
  }
  return next;
}

function toListItem(task: TaskRow): TaskListItem {
  const counts = countsOf(task);
  return {
    taskId: task.taskId,
    title: task.title,
    status: task.status,
    assignees: assigneesOf(task),
    checklist: counts,
    version: task.version,
    startDate: task.startDate ?? null,
    dueDate: task.dueDate ?? null,
    startTime: task.startTime ?? null,
    dueTime: task.dueTime ?? null,
    starred: task.starred ?? false,
  };
}

function seedOperators(): OperatorRow[] {
  return [
    { eventId: localEvent.eventId, userId: localUsers[0].userId, displayName: localUsers[0].displayName, role: "OWNER" },
    { eventId: localEvent.eventId, userId: localUsers[1].userId, displayName: localUsers[1].displayName, role: "MANAGER" },
    { eventId: localEvent.eventId, userId: localUsers[2].userId, displayName: localUsers[2].displayName, role: "STAFF" },
  ];
}

function seedChecklistTask(): TaskRow {
  // Checklist rows come with `POST /tasks` `checklist` (DEC-100) or `POST …/items` (#999).
  // This seed task has two, so the progress screens have something to check.
  return {
    eventId: localEvent.eventId,
    taskId: "00000000-0000-4000-8000-000000000040",
    title: "안내문 출력",
    status: "TODO",
    version: 0,
    primaryUserId: null,
    secondaryUserIds: [],
    completedByUserId: null,
    completedByDisplayName: null,
    completedAt: null,
    items: [
      {
        itemId: "00000000-0000-4000-8000-000000000041",
        label: "출력",
        position: 0,
        checked: false,
        checkedByUserId: null,
        checkedByDisplayName: null,
        checkedAt: null,
      },
      {
        itemId: "00000000-0000-4000-8000-000000000042",
        label: "배포",
        position: 1,
        checked: true,
        checkedByUserId: localUsers[0].userId,
        checkedByDisplayName: localUsers[0].displayName,
        checkedAt: "2026-10-16T00:00:00Z",
      },
    ],
  };
}
