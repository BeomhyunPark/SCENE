package app.scene.event.team;

import java.time.LocalDate;
import java.util.UUID;

/**
 * One team with its task progress: {@code done} of {@code total} tasks that are not cancelled, and
 * the earliest due date of an open task that is past due, or null when none is.
 */
public record TeamSummaryRow(
    UUID teamId, String name, int members, int done, int total, LocalDate overdueSince) {}
