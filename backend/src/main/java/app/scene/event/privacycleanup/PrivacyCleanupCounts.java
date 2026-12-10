package app.scene.event.privacycleanup;

/** Head counts taken just before a cleanup, by SQL. Numbers only. */
public record PrivacyCleanupCounts(
    long participants, long submitted, long withdrawn, long checkedIn, long groups, long rooms) {}
