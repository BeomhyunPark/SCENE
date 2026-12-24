package app.scene.common.retention;

import java.util.UUID;

/**
 * A table that holds records a law says to keep after their account or organization is gone. The
 * deletion calls it first, inside its own transaction; the source copies its rows to {@link
 * RetainedRecords#keep} and deletes them, so nothing of them stays where the app reads.
 */
public interface RetentionSource {

  /** Before an account is deleted. */
  default void accountDeleted(UUID userId) {}

  /** Before an organization is deleted, after its events are gone. */
  default void spaceDeleted(UUID spaceId) {}
}
