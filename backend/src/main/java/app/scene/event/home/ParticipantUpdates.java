package app.scene.event.home;

import app.scene.event.notification.NotificationSummary;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;

/**
 * {@code GET /participant/updates} (DEC-080 §4). The screen compares each value with the last one
 * it read and reloads only the cards whose value differs. Event-scope values ({@code home} … {@code
 * mealOrder}) are the same for every participant of the event; {@code checkIn}, {@code application}
 * and {@code notifications} are the participant's own (with a Kakao family, {@code checkIn} is the
 * newest of the members and {@code application} the sum of their revisions, DEC-130 §5). {@code
 * fee} (DEC-132) is the settings version plus the members' fee row versions, left out while the
 * event has no fee settings.
 */
public record ParticipantUpdates(
    long home,
    long schedule,
    long notices,
    long group,
    long rooms,
    long rides,
    long mealOrder,
    long checkIn,
    long application,
    @JsonInclude(JsonInclude.Include.NON_NULL) Long fee,
    NotificationSummary notifications,
    int pollAfterSeconds,
    Instant serverTime) {}
