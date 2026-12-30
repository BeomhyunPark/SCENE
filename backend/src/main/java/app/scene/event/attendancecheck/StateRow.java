package app.scene.event.attendancecheck;

import java.util.UUID;

/** One asked participant and their state. */
public record StateRow(UUID participantId, CheckState state) {}
