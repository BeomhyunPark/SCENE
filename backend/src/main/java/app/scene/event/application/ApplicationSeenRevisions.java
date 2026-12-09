package app.scene.event.application;

import app.scene.event.application.mapper.ApplicationSeenMapper;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Which revision of each participant's application an operator has opened (#844, #841 decision
 * 2026-12-08). The applicant table shows "수정됨" to that operator only while the current revision is
 * above the one they opened. A personal read marker, not event data: it is written whatever the
 * event's lifecycle status (#802 guards event data only), is not audited and is not exported.
 */
@Component
public class ApplicationSeenRevisions {

  private final ApplicationSeenMapper seen;

  public ApplicationSeenRevisions(ApplicationSeenMapper seen) {
    this.seen = seen;
  }

  /** Records that {@code userId} opened {@code revision}; an older revision never lowers it. */
  public void mark(
      UUID spaceId, UUID eventId, UUID participantId, UUID userId, int revision, Instant at) {
    if (participantId == null) {
      return;
    }
    seen.markSeen(spaceId, eventId, participantId, userId, revision, at);
  }

  /** Participant id to the highest revision {@code userId} opened; never opened is absent. */
  public Map<UUID, Integer> byParticipant(UUID spaceId, UUID eventId, UUID userId) {
    Map<UUID, Integer> out = new HashMap<>();
    for (ApplicationSeenRow row : seen.listByUser(spaceId, eventId, userId)) {
      out.put(row.participantId(), row.revision());
    }
    return out;
  }
}
