package app.scene.event.ride;

import java.util.List;

/**
 * One column of the ride board (DEC-134): a direction ({@code OUTBOUND} 갈 때, {@code RETURN} 올 때)
 * and a kind ({@code VEHICLE} 차량, {@code FLIGHT} 항공편). A participant has at most one ride per lane.
 * {@link #DEFAULT} is the lane every request without {@code leg}/{@code kind} reads and writes, the
 * only lane before DEC-134.
 */
public record RideLane(String leg, String kind) {

  public static final String OUTBOUND = "OUTBOUND";
  public static final String RETURN = "RETURN";
  public static final String VEHICLE = "VEHICLE";
  public static final String FLIGHT = "FLIGHT";

  public static final RideLane DEFAULT = new RideLane(OUTBOUND, VEHICLE);

  /** Trip order: bus to the airport, flight out, flight back, bus home. */
  public static final List<RideLane> ORDER =
      List.of(
          DEFAULT,
          new RideLane(OUTBOUND, FLIGHT),
          new RideLane(RETURN, FLIGHT),
          new RideLane(RETURN, VEHICLE));

  public boolean flight() {
    return FLIGHT.equals(kind);
  }

  /** Position in {@link #ORDER}. */
  public int rank() {
    return ORDER.indexOf(this);
  }

  /** A lane of a stored ride or snapshot; a snapshot from before DEC-134 has no kind. */
  public static RideLane of(String leg, String kind) {
    return new RideLane(leg == null ? OUTBOUND : leg, kind == null ? VEHICLE : kind);
  }

  public static boolean validLeg(String value) {
    return OUTBOUND.equals(value) || RETURN.equals(value);
  }

  public static boolean validKind(String value) {
    return VEHICLE.equals(value) || FLIGHT.equals(value);
  }
}
