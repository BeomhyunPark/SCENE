package app.scene.event.team;

import java.util.UUID;

/** One {@code schedule_item_teams} row: a team that sees a schedule item (#1273). */
public record ScheduleItemTeamRow(UUID itemId, UUID teamId) {}
