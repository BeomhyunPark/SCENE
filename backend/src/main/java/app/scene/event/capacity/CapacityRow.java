package app.scene.event.capacity;

import java.time.Instant;
import java.util.UUID;

/**
 * The stored {@code event_capacities} row. {@code drawnByName} is the drawer's name in the event,
 * or null before the draw.
 */
public record CapacityRow(
    int seats, String method, Instant drawnAt, UUID drawnBy, String drawnByName, int version) {

  public static final String FIRST_COME = "FIRST_COME";
  public static final String LOTTERY = "LOTTERY";
  public static final String MANUAL = "MANUAL";

  /** Whether seats go out by themselves now: in order, or in the drawn order after a draw. */
  public boolean automatic() {
    return FIRST_COME.equals(method) || (LOTTERY.equals(method) && drawnAt != null);
  }

  /** A lottery not drawn yet: everyone waits with no place in line. */
  public boolean beforeDraw() {
    return LOTTERY.equals(method) && drawnAt == null;
  }
}
