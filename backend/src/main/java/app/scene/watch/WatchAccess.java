package app.scene.watch;

import java.time.Instant;
import java.util.List;

/**
 * 접속 기록 for the monthly check (#1396): operator sign-ins and the privacy actions that open or take
 * out participant data, newest first. People's names come masked.
 */
public record WatchAccess(List<Row> rows, boolean more) {

  /**
   * {@code kind} is {@code SIGN_IN}, {@code SIGN_IN_FAILED}, {@code SIGN_OUT} or an audit action.
   * {@code reason} is a failed sign-in's code. {@code count} is how many people the action held.
   */
  public record Row(
      Instant at,
      String kind,
      String name,
      String spaceName,
      String eventName,
      String reason,
      Long count,
      String ip) {}
}
