package app.scene.event.task;

import java.util.UUID;

/** One assignee of a task (#834), as list, detail and command bodies show it. */
public record TaskAssignee(UUID userId, String displayName) {}
