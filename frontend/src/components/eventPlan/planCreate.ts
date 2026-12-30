import { putEventOverview, isEmptyOverview, type EventOverview } from "../../api/eventOverview";
import { createEvent, type CreateEventInput, type EventDetail } from "../../api/events";
import { createForm, type FormDetail } from "../../api/forms";
import type { ImportedForm } from "../../api/formImport";
import { addScheduleItems, type PasteAddItem } from "../../api/schedulePaste";
import { createTask } from "../../api/tasks";
import { applyExample } from "../formBuilder/formExamples";
import { importedExample } from "../formBuilder/importedForm";

/** What the operator kept of a plan, as the ordinary requests take it. */
export type PlanChoice = {
  event: CreateEventInput;
  overview: EventOverview;
  schedule: PasteAddItem[];
  tasks: { title: string; description?: string; dueDate?: string }[];
  form: { read: ImportedForm; off: ReadonlySet<string> } | null;
};

export type PlanPart = "event" | "schedule" | "tasks" | "form";

/** How far it came: a second try goes on from here, so nothing is made twice. */
export type PlanProgress = { event: EventDetail | null; schedule: boolean; tasks: number; form: FormDetail | null };

export const NOT_STARTED: PlanProgress = { event: null, schedule: false, tasks: 0, form: null };

/**
 * Makes the event, then its timetable, tasks and form, each through the request its own screen makes
 * (DEC-191). `onProgress` gets every step as it is saved; the part being made is told by `onPart`.
 */
export async function createFromPlan(
  spaceId: string,
  choice: PlanChoice,
  from: PlanProgress,
  onProgress: (progress: PlanProgress) => void,
  onPart: (part: PlanPart) => void,
): Promise<EventDetail> {
  let progress = from;
  const saved = (step: Partial<PlanProgress>) => {
    progress = { ...progress, ...step };
    onProgress(progress);
  };
  let event = progress.event;
  if (!event) {
    onPart("event");
    event = await createEvent(spaceId, choice.event);
    saved({ event });
    // As on 새 행사 만들기: the event is made either way, and 행사 설정 can take the overview later.
    if (!isEmptyOverview(choice.overview)) await putEventOverview(event.eventId, choice.overview).catch(() => undefined);
  }
  if (!progress.schedule && choice.schedule.length > 0) {
    onPart("schedule");
    await addScheduleItems(event.eventId, choice.schedule);
    saved({ schedule: true });
  }
  while (progress.tasks < choice.tasks.length) {
    onPart("tasks");
    await createTask(event.eventId, choice.tasks[progress.tasks]!);
    saved({ tasks: progress.tasks + 1 });
  }
  if (choice.form) {
    onPart("form");
    const form = progress.form ?? (await createForm(event.eventId));
    saved({ form });
    await applyExample(event.eventId, form, importedExample(choice.form.read, choice.form.off, event), event, (detail) => saved({ form: detail }));
  }
  return event;
}
