package app.scene.event.headcount;

import app.scene.event.headcount.HeadcountViews.Contact;
import app.scene.event.headcount.HeadcountViews.Headcount;
import app.scene.event.participant.ParticipantSelf;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/**
 * 인원 확인 by a 담당 or a 조장 (DEC-176). {@code rideId} null is the reader's own group. Who may count
 * whom is in {@link HeadcountService}. No audit row; a phone leaves a {@code privacy_logs} row.
 */
@Service
public class ParticipantHeadcountService {

  private final HeadcountService headcounts;

  public ParticipantHeadcountService(HeadcountService headcounts) {
    this.headcounts = headcounts;
  }

  @Transactional(readOnly = true)
  public Headcount view(ParticipantSelf self, UUID rideId) {
    return headcounts.view(scope(self, rideId));
  }

  @Transactional
  public Headcount mark(ParticipantSelf self, UUID rideId, UUID participantId, JsonNode body) {
    boolean present = HeadcountBodies.present(body);
    return headcounts.mark(scope(self, rideId), participantId, present);
  }

  @Transactional
  public Headcount restart(ParticipantSelf self, UUID rideId) {
    return headcounts.restart(scope(self, rideId));
  }

  @Transactional
  public Contact contact(ParticipantSelf self, UUID rideId, UUID participantId) {
    return headcounts.contact(scope(self, rideId), self.participantId(), participantId);
  }

  private HeadcountService.Scope scope(ParticipantSelf self, UUID rideId) {
    return headcounts.scope(self.spaceId(), self.eventId(), self.participantId(), rideId);
  }
}
