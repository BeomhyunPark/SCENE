package app.scene.event.retrospective.draft;

/**
 * The numbers of one event (DEC-101 §2), counted by SQL. {@code withdrawn} is people whose latest
 * application is withdrawn. {@code tasksLate} is tasks with a due date that were finished after it
 * (Korean date) or are still open after it.
 */
public record DraftCounts(
    int submitted,
    int withdrawn,
    int checkedIn,
    int groups,
    int assigned,
    int leaders,
    int groupPublications,
    int noticesPublished,
    int tasksTotal,
    int tasksDone,
    int tasksDoing,
    int tasksTodo,
    int tasksCancelled,
    int tasksWithDue,
    int tasksLate) {}
