package app.scene.event.audience;

/**
 * Audience types (DEC-080 §8). {@code ALL}: every active participant. {@code LEADERS}: active
 * participants marked leader in the latest group publication. {@code STAFF}: no participant.
 * Operators see every item whatever the audience.
 *
 * <p>The picked types (DEC-178) are for notices only. {@code GROUP}, {@code RIDE} and {@code ROOM}
 * carry the ids of groups, rides and rooms: active participants in one of them by the latest
 * publication. {@code UNPAID}: active participants who owe the 회비 and are not confirmed as paid.
 */
public enum AudienceType {
  ALL,
  LEADERS,
  STAFF,
  GROUP,
  RIDE,
  ROOM,
  UNPAID;

  /** Whether it is one of the picked types (DEC-178), which only a notice takes. */
  public boolean picked() {
    return hasIds() || this == UNPAID;
  }

  /** Whether an entry of this type carries {@code ids}. */
  public boolean hasIds() {
    return this == GROUP || this == RIDE || this == ROOM;
  }
}
