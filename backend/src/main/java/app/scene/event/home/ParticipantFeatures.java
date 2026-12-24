package app.scene.event.home;

import app.scene.event.feature.EventFeature;
import app.scene.event.feed.FeedVersions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Set;

/**
 * Which participant areas are on (DEC-080 §2, DEC-120). The operator's stored feature comes first:
 * a feature that is off ({@code event_features}) hides its area, whatever is published. A feature
 * that is on shows its area:
 *
 * <p>{@code groups} and {@code rooms} follow the stored feature alone (#1304): the event type no
 * longer decides. Meal order is on only once something is published ({@code
 * participant_feed_versions} above 0); it has no publish path yet, so it stays off, and the key
 * stays in the answer so screens need no change when it comes back.
 *
 * <p>Rides (DEC-118 §10, §15) show only once something is published, and the key is left out until
 * a publication exists, so an event that does not use vehicles has no trace of them.
 *
 * <p>{@code checkin} (the arrival QR) and {@code wrapup} (the survey card) have no rule of their
 * own: they are on exactly when the stored feature is on (#1028, DEC-120 §4).
 *
 * <p>{@code fees} (DEC-132) is present, {@code true}, only while the 회비 feature is on and an amount
 * is set; otherwise the key is left out, so an event without fees answers as before.
 *
 * <p>{@code questions} (DEC-157) is present, {@code true}, only while the 질문 feature is on.
 *
 * <p>Every event that existed before #1003 has every feature on (#1004). The answer shape stays.
 */
public record ParticipantFeatures(
    boolean schedule,
    boolean notices,
    boolean groups,
    boolean rooms,
    @JsonInclude(JsonInclude.Include.NON_NULL) Boolean rides,
    boolean mealOrder,
    boolean checkin,
    boolean wrapup,
    @JsonInclude(JsonInclude.Include.NON_NULL) Boolean fees,
    @JsonInclude(JsonInclude.Include.NON_NULL) Boolean questions) {

  public static ParticipantFeatures of(
      FeedVersions versions, Set<EventFeature> on, boolean feeSet) {
    return new ParticipantFeatures(
        true,
        true,
        on.contains(EventFeature.GROUPS),
        on.contains(EventFeature.ROOMS),
        on.contains(EventFeature.RIDES) && versions.rides() > 0 ? Boolean.TRUE : null,
        versions.mealOrder() > 0,
        on.contains(EventFeature.CHECKIN),
        on.contains(EventFeature.WRAPUP),
        on.contains(EventFeature.FEES) && feeSet ? Boolean.TRUE : null,
        on.contains(EventFeature.QUESTIONS) ? Boolean.TRUE : null);
  }
}
