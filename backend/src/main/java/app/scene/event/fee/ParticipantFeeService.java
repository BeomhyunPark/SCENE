package app.scene.event.fee;

import app.scene.event.feature.EventFeature;
import app.scene.event.feature.EventFeatureRepository;
import app.scene.event.fee.mapper.FeeMapper;
import app.scene.event.participant.ParticipantSelf;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in participant's own fee (DEC-132, api.md "회비"). Reads only the session's event and
 * participant. {@code OFF} while the feature is off or no amount is set, so a hidden feature shows
 * nothing even when called directly. No audit; the event state does not gate reading.
 */
@Service
public class ParticipantFeeService {

  private final FeeMapper fees;
  private final EventFeatureRepository features;

  public ParticipantFeeService(FeeMapper fees, EventFeatureRepository features) {
    this.fees = fees;
    this.features = features;
  }

  @Transactional(readOnly = true)
  public ParticipantFee current(ParticipantSelf self) {
    if (!features.find(self.spaceId(), self.eventId()).contains(EventFeature.FEES)) {
      return ParticipantFee.of(ParticipantFee.OFF);
    }
    FeeSettingsRow settings = fees.findSettings(self.spaceId(), self.eventId());
    if (settings == null || settings.amount() == null) {
      return ParticipantFee.of(ParticipantFee.OFF);
    }
    FeePersonRow me =
        fees.findPeople(self.spaceId(), self.eventId(), self.participantId()).stream()
            .findFirst()
            .orElse(null);
    if (me == null) {
      return ParticipantFee.of(ParticipantFee.NOT_ELIGIBLE);
    }
    return new ParticipantFee(
        me.paid() ? ParticipantFee.PAID : ParticipantFee.UNPAID,
        me.customAmount() != null ? me.customAmount() : settings.amount(),
        settings.guide(),
        settings.dueDate(),
        me.paid() ? me.paidAt() : null);
  }
}
