package app.scene.event.task;

import java.util.UUID;

/** One {@code task_assignees} row with the person's display name. */
public record TaskAssigneeRow(UUID taskId, UUID userId, String displayName, boolean primary) {}
