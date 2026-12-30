package app.scene.event.home;

import app.scene.event.feature.EventFeature;
import app.scene.event.lifecycle.EventDays;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

/**
 * Event, form notice, whether the participant has a SUBMITTED application (or a WAITING one,
 * DEC-158), and the event's features that are on as comma-separated keys, or null when none is
 * (DEC-120). {@code timeZone} is the event's zone (DEC-131). {@code feeSet} is whether a 회비 amount
 * is saved (DEC-132). The three words are the stored columns, NULL for 또래·집회·조 (#1302). {@code
 * capacitySet} is whether the event has seats, so a home without them reads no line (DEC-158).
 * {@code posterId} is the event's poster, or null (DEC-174).
 */
public record HomeRow(
    UUID eventId,
    String name,
    String lifecycleStatus,
    LocalDate startDate,
    LocalDate endDate,
    String place,
    String eventType,
    String completionNotice,
    UUID formId,
    boolean acceptingApplications,
    Instant opensAt,
    Instant closesAt,
    boolean submitted,
    boolean waiting,
    String features,
    String timeZone,
    boolean feeSet,
    String cohortWord,
    String meetingWord,
    String groupWord,
    String eventDates,
    boolean capacitySet,
    UUID posterId) {

  /** The event days (#1324). */
  public EventDays days() {
    return EventDays.of(startDate, endDate, eventDates);
  }

  /** The features that are on. */
  public Set<EventFeature> featureSet() {
    Set<EventFeature> on = EnumSet.noneOf(EventFeature.class);
    if (features != null) {
      for (String key : features.split(",")) {
        EventFeature.find(key).ifPresent(on::add);
      }
    }
    return on;
  }
}
