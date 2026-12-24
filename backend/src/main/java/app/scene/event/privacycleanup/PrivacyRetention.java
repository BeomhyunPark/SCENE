package app.scene.event.privacycleanup;

import java.time.LocalDate;
import java.util.Set;

/**
 * How long an event keeps its participants (#1395, DEC-153): {@code months} after {@code endDate},
 * and never before {@code notBefore}. {@code timeZone} is the event's zone, whose today decides.
 */
public record PrivacyRetention(
    int months, LocalDate endDate, LocalDate notBefore, String timeZone) {

  /** The periods an OWNER can choose. 12 is the default and the longest (the 처리방침 says 1년). */
  public static final Set<Integer> CHOICES = Set.of(1, 3, 6, 12);

  /** Days between the warning to the OWNERs and the delete. */
  public static final int WARN_DAYS = 7;

  /** The day the automatic delete runs, or null without an end date. */
  public LocalDate deleteOn() {
    if (endDate == null) {
      return null;
    }
    LocalDate due = endDate.plusMonths(months);
    return notBefore != null && notBefore.isAfter(due) ? notBefore : due;
  }
}
