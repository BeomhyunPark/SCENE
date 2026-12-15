package app.scene.event.home;

import app.scene.event.EventType;
import app.scene.event.feature.EventFeature;
import app.scene.event.feed.FeedVersions;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Set;

/**
 * Which participant areas are on (DEC-080 §2, DEC-120). The operator's stored feature comes first:
 * a feature that is off ({@code event_features}) hides its area, whatever is published. A feature
 * that is on shows its area by the two rules below, as before #1003:
 *
 * <ol>
 *   <li>Event type default: {@code RETREAT} and {@code CAMP} turn {@code groups} and {@code rooms}
 *       on; other types and no type turn on {@code schedule} and {@code notices} only. Meal order
 *       is never on by default: it is out of the January 2027 scope (DEC-086 is on hold, decided
 *       2026-11-20).
 *   <li>An area with something published is on: its {@code participant_feed_versions} value is
 *       above 0. Publish paths bump that value, so schedule, notices and rooms turn on by
 *       themselves without this class reading their tables. Meal order has no publish path yet, so
 *       it stays off; the key stays in the answer so screens need no change when it comes back.
 * </ol>
 *
 * Rides (DEC-118 §10, §15) follow rule 2 only, and the key is left out until a publication exists,
 * so an event that does not use vehicles has no trace of them.
 *
 * <p>{@code checkin} (the arrival QR) and {@code wrapup} (the survey card) have no rule of their
 * own: they are on exactly when the stored feature is on (#1028, DEC-120 §4).
 *
 * <p>{@code fees} (DEC-132) is present, {@code true}, only while the 회비 feature is on and an amount
 * is set; otherwise the key is left out, so an event without fees answers as before.
 *
 * <p>Every event that existed before #1003 has every feature on (#1004), so its answer is the same
 * as before. #1007 replaces rule 1 with the stored feature alone. The answer shape stays.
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
    @JsonInclude(JsonInclude.Include.NON_NULL) Boolean fees) {

  public static ParticipantFeatures of(
      String eventType, FeedVersions versions, Set<EventFeature> on, boolean feeSet) {
    boolean all =
        EventType.RETREAT.name().equals(eventType) || EventType.CAMP.name().equals(eventType);
    return new ParticipantFeatures(
        true,
        true,
        on.contains(EventFeature.GROUPS) && (all || versions.groups() > 0),
        on.contains(EventFeature.ROOMS) && (all || versions.rooms() > 0),
        on.contains(EventFeature.RIDES) && versions.rides() > 0 ? Boolean.TRUE : null,
        versions.mealOrder() > 0,
        on.contains(EventFeature.CHECKIN),
        on.contains(EventFeature.WRAPUP),
        on.contains(EventFeature.FEES) && feeSet ? Boolean.TRUE : null);
  }
}
