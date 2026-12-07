import { beforeEach, describe, expect, it } from "vitest";
import { localEvent, localUsers } from "./fixtures/seed";
import { createTask, patchTask, resetTaskStore, taskDetail } from "./taskStore";

const EVENT = localEvent.eventId;
const OWNER = localUsers[0].userId;
const STAFF = localUsers[2].userId;

function cancelled(): string {
  const created = createTask(EVENT, OWNER, { title: "취소할 업무", assigneeUserId: OWNER });
  if ("code" in created) throw new Error(created.code);
  const result = patchTask(EVENT, created.taskId, OWNER, { status: "CANCELLED" });
  if ("code" in result) throw new Error(result.code);
  return created.taskId;
}

describe("mock patchTask on a cancelled task (#740)", () => {
  beforeEach(() => resetTaskStore());

  it.each([
    ["title", { title: "새 제목" }],
    ["assignee", { assigneeUserId: STAFF }],
    ["assignee cleared", { assigneeUserId: null }],
    ["due date", { dueDate: "2027-01-10" }],
  ])("rejects a %s change with 409 INVALID_TASK_STATE / TASK_CANCELLED and keeps the task", (_name, body) => {
    const taskId = cancelled();
    const before = taskDetail(EVENT, taskId, OWNER);
    const rejected = patchTask(EVENT, taskId, OWNER, body);
    expect(rejected).toMatchObject({ status: 409, code: "INVALID_TASK_STATE", reason: "TASK_CANCELLED" });
    expect(taskDetail(EVENT, taskId, OWNER)).toEqual(before);
  });

  it("still accepts the same cancel again and an unchanged title (no-op, like the server)", () => {
    const taskId = cancelled();
    expect(patchTask(EVENT, taskId, OWNER, { status: "CANCELLED" })).toMatchObject({ taskId });
    expect(patchTask(EVENT, taskId, OWNER, { title: "취소할 업무" })).toMatchObject({ taskId });
  });

  it("judges validation before the cancelled state, like the server", () => {
    const taskId = cancelled();
    expect(patchTask(EVENT, taskId, OWNER, { title: "" })).toMatchObject({ status: 400, code: "VALIDATION_FAILED" });
  });
});
