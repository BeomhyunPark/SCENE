package app.scene.event.schedule;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Shapes of the 큐시트 routes (DEC-177). */
public final class CueSheetViews {

  private CueSheetViews() {}

  /**
   * {@code version} is 0 before the first save. {@code serverTime} lets a phone whose clock is off
   * count the same minutes as the others.
   */
  public record Sheet(UUID itemId, int version, List<Cue> cues, Instant serverTime) {
    public Sheet {
      cues = List.copyOf(cues);
    }
  }

  /** {@code startedAt}: when the cue really started, null until then. */
  public record Cue(
      UUID cueId, String title, String person, int minutes, String note, Instant startedAt) {}
}
