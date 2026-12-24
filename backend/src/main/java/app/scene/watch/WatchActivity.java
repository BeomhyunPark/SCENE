package app.scene.watch;

import java.time.Instant;
import java.util.List;

/** What one organization did, in order (#1392). Never who did it, nor to whom. */
public record WatchActivity(List<Step> steps) {

  /**
   * {@code kind} is an audit action, or one of {@code EVENT_CREATED}, {@code FORM_CREATED}, {@code
   * FORM_OPENED}, {@code FIRST_SCHEDULE_ITEM}, {@code FIRST_APPLICATION}, {@code AI} and {@code
   * ERROR}. {@code detail} is the feature key, the AI feature or the error's name, or null.
   */
  public record Step(Instant at, String kind, String eventName, String detail) {}
}
