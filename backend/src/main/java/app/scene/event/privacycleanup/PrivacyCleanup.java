package app.scene.event.privacycleanup;

import java.time.Instant;
import java.util.List;

/**
 * 개인정보 삭제 state of one event (DEC-113). {@code participants} is how many people the event still
 * holds. {@code lastRun} is the latest run, or null when it has never run.
 */
public record PrivacyCleanup(String eventStatus, long participants, Run lastRun) {

  /** One run: who and when, how many went, and the anonymous numbers kept. */
  public record Run(
      Instant executedAt,
      String executedByDisplayName,
      long deletedParticipants,
      long deletedRows,
      Kept kept) {}

  /**
   * Numbers kept after the people are gone. {@code submitted}: people with a live application;
   * {@code withdrawn}: people whose latest application was withdrawn; {@code checkedIn}: arrived;
   * {@code groups}, {@code rooms}: how many were made; {@code meals}: planned and arrived per meal
   * slot, as 식수 현황 showed them at the moment of the run.
   */
  public record Kept(
      long submitted,
      long withdrawn,
      long checkedIn,
      long groups,
      long rooms,
      List<Meal> meals) {}

  public record Meal(int day, String date, String slotId, String meal, long planned, long arrived) {}
}
