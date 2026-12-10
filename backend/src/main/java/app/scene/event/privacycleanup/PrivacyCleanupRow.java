package app.scene.event.privacycleanup;

import java.time.Instant;

/** The latest {@code event_privacy_cleanups} row with the runner's display name. */
public record PrivacyCleanupRow(
    Instant executedAt, String executedByDisplayName, String deleted, String kept) {}
