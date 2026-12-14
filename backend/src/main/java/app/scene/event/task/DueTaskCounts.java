package app.scene.event.task;

/** Open tasks past their due date and due from today on, as {@link TaskRepository#countDue}. */
public record DueTaskCounts(int overdue, int soon) {}
