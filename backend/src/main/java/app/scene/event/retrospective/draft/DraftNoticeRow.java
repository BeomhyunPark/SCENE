package app.scene.event.retrospective.draft;

import java.time.Instant;

/** A published notice's title and first publication time. */
public record DraftNoticeRow(String title, Instant firstPublishedAt) {}
