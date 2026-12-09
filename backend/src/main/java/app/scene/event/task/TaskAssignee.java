package app.scene.event.task;

import java.util.UUID;

/**
 * One assignee of a task (#834), as list, detail and command bodies show it. {@code primary} marks
 * the one 주 담당자; the others are 부담당자.
 */
public record TaskAssignee(UUID userId, String displayName, boolean primary) {}
