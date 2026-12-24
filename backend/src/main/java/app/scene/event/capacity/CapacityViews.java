package app.scene.event.capacity;

import java.time.Instant;
import java.util.UUID;

/** The JSON shapes of 정원과 대기 (DEC-158). */
public final class CapacityViews {

  private CapacityViews() {}

  /**
   * {@code settings} is null when the event takes everyone. {@code confirmed} counts the people
   * holding a seat and {@code waiting} the people in line.
   */
  public record State(Settings settings, int confirmed, int waiting) {}

  /** {@code draw} is set once a lottery was drawn: when, and the drawer's name in the event. */
  public record Settings(int seats, String method, Draw draw, int version) {}

  public record Draw(Instant drawnAt, String drawnBy) {}

  /** {@code result} is {@code CONFIRMED} or {@code ALREADY_CONFIRMED}. */
  public record Confirmed(String result, UUID participantId) {}

  /**
   * One person in line for the operator table. {@code position} is their place (1 first), null
   * before a draw. {@code family} counts the people of the same Kakao account or phone in line,
   * this person included.
   */
  public record Waiting(
      UUID applicationId,
      UUID participantId,
      String name,
      Instant appliedAt,
      Integer position,
      int family) {}

  /**
   * What a waiting participant sees. {@code status} is {@code WAITING}; {@code method} is how seats
   * are given; {@code beforeDraw} is true while a lottery is not drawn; {@code position} is their
   * place in line, null before a draw or when operators choose.
   */
  public record ParticipantSeat(
      String status, String method, boolean beforeDraw, Integer position) {}
}
