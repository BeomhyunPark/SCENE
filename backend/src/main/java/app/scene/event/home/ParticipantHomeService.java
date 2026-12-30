package app.scene.event.home;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.capacity.CapacityService;
import app.scene.event.emergency.EmergencyContact;
import app.scene.event.emergency.mapper.EmergencyContactMapper;
import app.scene.event.feed.FeedVersions;
import app.scene.event.feed.ParticipantFeedVersions;
import app.scene.event.form.RegistrationWindow;
import app.scene.event.home.mapper.ParticipantHomeQueryMapper;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.notification.NotificationRecipient;
import app.scene.event.notification.Notifications;
import app.scene.event.participant.ParticipantProperties;
import app.scene.event.participant.ParticipantSelf;
import app.scene.event.participant.kakao.ParticipantPeopleService;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Participant home and refresh values (DEC-080 §3–4). Reads only the session's event and
 * participant. No audit; the event state does not gate reading.
 *
 * <p>{@link #updates} reads three statements after the session check: the event's {@code
 * participant_feed_versions} row, the participant's notification summary, and the participant's
 * newest check-in log and application revision. It never reads publications, notices or schedule
 * tables.
 */
@Service
public class ParticipantHomeService {

  private final ParticipantHomeQueryMapper home;
  private final EmergencyContactMapper emergencyContacts;
  private final ParticipantFeedVersions feedVersions;
  private final Notifications notifications;
  private final ParticipantProperties properties;
  private final Clock clock;
  private final CapacityService capacity;

  public ParticipantHomeService(
      ParticipantHomeQueryMapper home,
      EmergencyContactMapper emergencyContacts,
      ParticipantFeedVersions feedVersions,
      Notifications notifications,
      ParticipantProperties properties,
      Clock clock,
      CapacityService capacity) {
    this.home = home;
    this.emergencyContacts = emergencyContacts;
    this.feedVersions = feedVersions;
    this.notifications = notifications;
    this.properties = properties;
    this.clock = clock;
    this.capacity = capacity;
  }

  @Transactional(readOnly = true)
  public ParticipantHome home(ParticipantSelf self) {
    HomeRow row = home.findHome(self.spaceId(), self.eventId(), self.participantId());
    if (row == null) {
      throw new SceneException(ErrorCode.AUTHENTICATION_REQUIRED);
    }
    FeedVersions versions = feedVersions.read(self.spaceId(), self.eventId());
    List<ParticipantPeopleService.Person> family =
        home.findFamily(self.spaceId(), self.eventId(), self.participantId());
    return new ParticipantHome(
        new ParticipantHome.HomeEvent(
            row.eventId(),
            row.name(),
            row.lifecycleStatus(),
            row.startDate(),
            row.endDate(),
            row.place(),
            EventZone.of(row.timeZone()).getId(),
            EventWords.of(row.cohortWord(), row.meetingWord(), row.groupWord()),
            row.days().apartDates(),
            row.posterId()),
        new ParticipantHome.HomeParticipant(
            self.name(),
            row.submitted()
                ? ParticipantHome.SUBMITTED
                : row.waiting() ? ParticipantHome.WAITING : ParticipantHome.NONE),
        row.completionNotice(),
        ParticipantFeatures.of(versions, row.featureSet(), row.feeSet()),
        updates(self, versions),
        family,
        applyFormId(row),
        row.capacitySet()
            ? capacity.seatsOf(
                self.spaceId(),
                self.eventId(),
                family.stream().map(ParticipantPeopleService.Person::participantId).toList())
            : Map.of(),
        emergencyContacts(self, row));
  }

  @Transactional(readOnly = true)
  public ParticipantUpdates updates(ParticipantSelf self) {
    return updates(self, feedVersions.read(self.spaceId(), self.eventId()));
  }

  private ParticipantUpdates updates(ParticipantSelf self, FeedVersions versions) {
    // DEC-130 §5: over the session's family (one statement); with one person, that person's own.
    ParticipantValuesRow values =
        home.findValues(self.spaceId(), self.eventId(), self.participantId());
    return new ParticipantUpdates(
        versions.home(),
        versions.schedule(),
        versions.notices(),
        versions.groups(),
        versions.rooms(),
        versions.rides(),
        versions.mealOrder(),
        values == null || values.checkIn() == null ? 0 : values.checkIn(),
        values == null || values.application() == null ? 0 : values.application(),
        values == null ? null : values.fee(),
        notifications.summary(NotificationRecipient.participant(self)),
        properties.pollAfterSeconds(),
        clock.instant());
  }

  /** 비상 연락 (DEC-160): while the event runs; an ended event no longer shows the phones. */
  private List<EmergencyContact> emergencyContacts(ParticipantSelf self, HomeRow row) {
    if (RegistrationWindow.ended(row.lifecycleStatus())
        || RegistrationWindow.pastEndDate(
            row.endDate(), java.time.ZoneId.of(row.timeZone()), clock.instant())) {
      return List.of();
    }
    return emergencyContacts.findContacts(self.spaceId(), self.eventId());
  }

  /** "한 명 더 신청하기" (DEC-130 §7): the form while it takes applications now, from the same row. */
  private UUID applyFormId(HomeRow row) {
    if (row.formId() == null) {
      return null;
    }
    Instant now = clock.instant();
    boolean open =
        RegistrationWindow.state(row.acceptingApplications(), row.opensAt(), row.closesAt(), now)
                == RegistrationWindow.State.OPEN
            && !RegistrationWindow.ended(row.lifecycleStatus())
            && !RegistrationWindow.pastEndDate(
                row.endDate(), java.time.ZoneId.of(row.timeZone()), now);
    return open ? row.formId() : null;
  }
}
