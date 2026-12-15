package app.scene.event.home;

import app.scene.event.feature.EventFeature;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

/**
 * Event, form notice, whether the participant has a SUBMITTED application, and the event's features
 * that are on as comma-separated keys, or null when none is (DEC-120). {@code feeSet} is whether a
 * 회비 amount is saved (DEC-132).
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
    boolean submitted,
    String features,
    boolean feeSet) {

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
