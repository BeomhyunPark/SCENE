import type { ChecklistItem, TaskActions, TaskAssignee, TaskDetail, TaskListItem, TaskOutcome, TaskProgress, TaskStatus } from "../api/tasks";
import { eventById, isMemberOf } from "./operatorStore";
import { localEvent, localUsers } from "./fixtures/seed";

type Role = "OWNER" | "MANAGER" | "STAFF";

type OperatorRow = { eventId: string; userId: string; displayName: string; role: Role };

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
  /** #834: several assignees, in no particular order (bodies list them by name). */
  assigneeUserIds: string[];
  completedByUserId: string | null;
  completedByDisplayName: string | null;
  completedAt: string | null;
  items: ItemRow[];
  startDate?: string | null;
  dueDate?: string | null;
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
  "DATA_EXPORT", "EVENT_READ", "EVENT_LIFECYCLE", "EVENT_USER_MANAGE",
];
const OWNER_ONLY = ["EVENT_LIFECYCLE", "EVENT_USER_MANAGE"];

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

export function tasksFor(eventId: string, actorId: string): TaskListItem[] | TaskFailure {
  const gate = open(eventId, actorId);
  if (gate) return gate;
  return tasks
    .filter((task) => task.eventId === eventId)
    .sort((left, right) => left.taskId.localeCompare(right.taskId))
    .map((task) => toListItem(task));
}

export function taskDetail(eventId: string, taskId: string, actorId: string): TaskDetail | TaskFailure {
  const missing = missingTask(eventId, taskId);
  if (missing) return missing;
  const gate = open(eventId, actorId);
  if (gate) return gate;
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
  if ("assigneeUserId" in body) return field("assigneeUserIds");
  const assignees = "assigneeUserIds" in body ? readAssignees(eventId, body.assigneeUserIds) : [];
  if (assignees === null) return field("assigneeUserIds");
  const dates = readDates(body, { startDate: null, dueDate: null });
  if ("field" in dates) return field(dates.field);
  const labels = readChecklist(body.checklist);
  if (labels === null) return field("checklist");
  const task: TaskRow = {
    ...dates,
    eventId,
    taskId: crypto.randomUUID(),
    title,
    status: "TODO",
    version: 0,
    assigneeUserIds: assignees,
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
  assignedListeners.forEach((listener) => listener(task, assignees.filter((id) => id !== actorId), actorId));
  return toDetail(task, actorId, null);
}

/** `assigneeUserIds` (#834): up to 20 operators of the event, repeats once. null = invalid. */
function readAssignees(eventId: string, value: unknown): string[] | null {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !operatorOn(eventId, entry)) return null;
    if (!ids.includes(entry)) ids.push(entry);
  }
  return ids;
}

type AssignedListener = (task: TaskRow, newAssignees: string[], actorId: string) => void;
const assignedListeners: AssignedListener[] = [];

/** The notification store hears who became an assignee (not the actor), like the server's TASK_ASSIGNED. */
export function onTaskAssigned(listener: AssignedListener): void {
  assignedListeners.push(listener);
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
  const archived = archivedFailure(eventId, actorId, task);
  if (archived) return archived;
  const before = { ...task, assigneeUserIds: [...task.assigneeUserIds] };
  let added: string[] = [];
  if ("title" in body) {
    if (typeof body.title !== "string") return field("title");
    const title = body.title.trim();
    if (title.length < 1 || title.length > 200) return field("title");
    task.title = title;
  }
  if ("assigneeUserId" in body) return field("assigneeUserIds");
  if ("assigneeUserIds" in body) {
    const next = readAssignees(eventId, body.assigneeUserIds);
    if (next === null) return field("assigneeUserIds");
    const same = next.length === task.assigneeUserIds.length && next.every((id) => task.assigneeUserIds.includes(id));
    if (!same) {
      added = next.filter((id) => !task.assigneeUserIds.includes(id) && id !== actorId);
      task.assigneeUserIds = next;
      task.version += 1;
    }
  }
  if ("startDate" in body || "dueDate" in body) {
    // Like the title: a date-only change keeps the version (#475).
    const dates = readDates(body, { startDate: task.startDate ?? null, dueDate: task.dueDate ?? null });
    if ("field" in dates) return field(dates.field);
    task.startDate = dates.startDate;
    task.dueDate = dates.dueDate;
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
      task.assigneeUserIds.join() !== before.assigneeUserIds.join() ||
      task.startDate !== before.startDate ||
      task.dueDate !== before.dueDate;
    if (changed) {
      Object.assign(task, before);
      return { status: 409, code: "INVALID_TASK_STATE", reason: "TASK_CANCELLED" };
    }
  }
  if (added.length > 0) assignedListeners.forEach((listener) => listener(task, added, actorId));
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
  return operators.filter((row) => row.eventId === eventId);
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
  const role = input.role;
  if (role !== "OWNER" && role !== "MANAGER" && role !== "STAFF") return field("role");
  const event = eventById(eventId)!;
  if (event.lifecycleStatus === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  if (operatorOn(eventId, input.userId)) return field("userId");
  if (!isMemberOf(event.spaceId, input.userId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const displayName = localUsers.find((user) => user.userId === input.userId)?.displayName ?? "";
  const row: OperatorRow = { eventId, userId: input.userId, displayName, role };
  operators.push(row);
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
    if (task.eventId === eventId && task.assigneeUserIds.includes(userId)) {
      task.assigneeUserIds = task.assigneeUserIds.filter((id) => id !== userId);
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
  const can = Boolean(row && (hasKey(row, "TASK_WRITE") || task.assigneeUserIds.includes(actorId)));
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
  // MANAGER has every key but the OWNER-only ones. STAFF reads and checks in (DEC-071).
  if (role === "OWNER") return [...KNOWN_KEYS].sort();
  if (role === "MANAGER") return KNOWN_KEYS.filter((key) => !OWNER_ONLY.includes(key)).sort();
  return ["CHECKIN_WRITE", "EVENT_READ"];
}

function countsOf(task: TaskRow): { done: number; total: number } {
  return { done: task.items.filter((item) => item.checked).length, total: task.items.length };
}

function actionsFor(task: TaskRow, actorId: string): TaskActions {
  const event = eventById(task.eventId);
  const row = operators.find((operator) => operator.eventId === task.eventId && operator.userId === actorId);
  const canWrite = Boolean(row && (hasKey(row, "TASK_WRITE") || task.assigneeUserIds.includes(actorId)));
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

/** Assignees by name, like the server's `assignees` (#834). */
function assigneesOf(task: TaskRow): TaskAssignee[] {
  return task.assigneeUserIds
    .map((userId) => ({ userId, displayName: display(task.eventId, userId) ?? "" }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.userId.localeCompare(b.userId));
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
  return { ...toProgress(task, actorId, outcome), title: task.title, startDate: task.startDate ?? null, dueDate: task.dueDate ?? null };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** startDate/dueDate as the server reads them (#475): present null clears; a start needs a due on or after it. */
function readDates(
  body: Record<string, unknown>,
  current: { startDate: string | null; dueDate: string | null },
): { startDate: string | null; dueDate: string | null } | { field: string } {
  const next = { ...current };
  for (const key of ["startDate", "dueDate"] as const) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) next[key] = null;
    else if (typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))) next[key] = value;
    else return { field: key };
  }
  // The server names dueDate for both (TaskCommandService.requireDateRange).
  if (next.startDate !== null && (next.dueDate === null || next.startDate > next.dueDate)) return { field: "dueDate" };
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
  // The live server adds checklist rows only when a task is created (`POST /tasks` `checklist`,
  // DEC-100). This seed task has two, so the progress screens have something to check.
  return {
    eventId: localEvent.eventId,
    taskId: "00000000-0000-4000-8000-000000000040",
    title: "안내문 출력",
    status: "TODO",
    version: 0,
    assigneeUserIds: [],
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
