package app.scene.event.history;

import java.util.List;

/** {@code nextCursor} is null on the last page. */
public record HistoryPage(List<HistoryEntry> items, String nextCursor) {}
