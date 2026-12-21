package app.scene.event.checkin;

import app.scene.common.error.ErrorCode;
import app.scene.common.error.SceneException;
import app.scene.event.lifecycle.EventRepository;
import app.scene.event.lifecycle.EventRow;
import app.scene.event.participant.ParticipantFamily;
import app.scene.event.participant.ParticipantIdentity;
import app.scene.event.participant.ParticipantSelf;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Family check-in QR (DEC-135, #1242): one value for a Kakao family (DEC-130 §5) that the desk
 * scans once for everyone. The value is signed for the session's own participant (the anchor) and
 * its Kakao account ({@link CheckInCodes#issueFamily}); the people are read at scan time: everyone
 * of the event linked to that account with a {@code SUBMITTED} application, oldest first. So a
 * child withdrawn after the value was shown is not checked in, and nobody outside the account ever
 * is. A value whose anchor is not in the event, has no Kakao link (a birth-date person), or whose
 * signature does not match is {@code 404 RESOURCE_NOT_FOUND}, as a wrong person QR.
 */
@Component
public class FamilyCheckIns {

  private final EventRepository events;
  private final CheckInRepository checkIns;
  private final CheckInCodes codes;
  private final ParticipantFamily family;
  private final DepartureRepository departures;
  private final Clock clock;

  public FamilyCheckIns(
      EventRepository events,
      CheckInRepository checkIns,
      CheckInCodes codes,
      ParticipantFamily family,
      DepartureRepository departures,
      Clock clock) {
    this.events = events;
    this.checkIns = checkIns;
    this.codes = codes;
    this.family = family;
    this.departures = departures;
    this.clock = clock;
  }

  /**
   * The session's family value and each member's arrival ({@code GET
   * /participant/check-in/family}). The event state decides like the person QR: {@code ENDED} and
   * {@code ARCHIVED} carry no value. A session without a Kakao link has no family value ({@code
   * 404}), and so has a server with no secret.
   */
  @Transactional(readOnly = true)
  public ParticipantFamilyCheckIn current(ParticipantSelf self) {
    UUID spaceId = self.spaceId();
    UUID eventId = self.eventId();
    EventRow event = events.find(spaceId, eventId).orElseThrow(FamilyCheckIns::missing);
    ParticipantIdentity anchor =
        family.person(spaceId, eventId, self.participantId()).orElseThrow(FamilyCheckIns::missing);
    if (anchor.kakaoUserId() == null) {
      throw missing();
    }
    Instant since = CheckInDay.since(event, clock.instant());
    List<ParticipantFamilyCheckIn.Member> members = new ArrayList<>();
    for (ParticipantIdentity person : family.submitted(spaceId, eventId, anchor.kakaoUserId())) {
      Optional<CheckIn> row = checkIns.findByParticipant(spaceId, eventId, person.id());
      boolean checkedIn = row.map(checkIn -> checkIn.checkedInSince(since)).orElse(false);
      Instant at = checkedIn ? row.get().checkedInAt() : null;
      Instant departedAt =
          ParticipantCheckInService.departedAt(departures, spaceId, eventId, person.id(), since);
      members.add(new ParticipantFamilyCheckIn.Member(person.id(), checkedIn, at, departedAt));
    }
    String status =
        switch (event.lifecycleStatus()) {
          case "ENDED", "ARCHIVED" -> ParticipantCheckIn.ENDED;
          case "DRAFT", "ACTIVE" ->
              members.isEmpty() ? ParticipantCheckIn.NOT_ELIGIBLE : ParticipantCheckIn.AVAILABLE;
          default ->
              throw new IllegalStateException("unknown event status " + event.lifecycleStatus());
        };
    if (!ParticipantCheckIn.AVAILABLE.equals(status)) {
      return new ParticipantFamilyCheckIn(status, null, members);
    }
    String code =
        codes
            .issueFamily(eventId, anchor.id(), anchor.kakaoUserId())
            .orElseThrow(FamilyCheckIns::missing);
    return new ParticipantFamilyCheckIn(status, code, members);
  }

  /**
   * The people a family value stands for now, oldest first, each as a check-in target. Any wrong
   * part of the value is {@code 404}. The caller holds the event row lock.
   */
  List<CheckInTarget> targets(UUID spaceId, UUID eventId, String code) {
    UUID anchorId = codes.familyAnchorOf(code).orElseThrow(FamilyCheckIns::missing);
    ParticipantIdentity anchor =
        family.person(spaceId, eventId, anchorId).orElseThrow(FamilyCheckIns::missing);
    if (!codes.matchesFamily(code, eventId, anchor.id(), anchor.kakaoUserId())) {
      throw missing();
    }
    List<CheckInTarget> targets = new ArrayList<>();
    for (ParticipantIdentity person : family.submitted(spaceId, eventId, anchor.kakaoUserId())) {
      targets.add(
          checkIns.findTarget(spaceId, eventId, person.id()).orElseThrow(FamilyCheckIns::missing));
    }
    return targets;
  }

  private static SceneException missing() {
    return new SceneException(ErrorCode.RESOURCE_NOT_FOUND);
  }
}
