package app.scene.event.team;

import java.util.UUID;

/** One {@code notice_teams} row: a team that reads a notice (#1273). */
public record NoticeTeamRow(UUID noticeId, UUID teamId) {}
