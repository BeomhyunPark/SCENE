package app.scene.space.notification;

import java.util.Objects;
import java.util.UUID;

/**
 * What a new organization notification says. {@code title} is at most 80 code points and {@code
 * body} at most 200; longer text is cut so a long event name never fails the action that made it.
 */
public record SpaceNotificationDraft(
    String kind, String targetType, UUID targetId, String title, String body) {

  public static final String EVENT_CREATED = "SPACE_EVENT_CREATED";
  public static final String MEMBER_JOINED = "SPACE_MEMBER_JOINED";
  public static final String MEMBER_LEFT = "SPACE_MEMBER_LEFT";

  public static final int TITLE_MAX = 80;
  public static final int BODY_MAX = 200;

  public SpaceNotificationDraft {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(targetType, "targetType");
    Objects.requireNonNull(title, "title");
    title = cut(title.strip(), TITLE_MAX);
    if (title.isEmpty()) {
      throw new IllegalArgumentException("notification title is empty");
    }
    body = body == null ? null : cut(body.strip(), BODY_MAX);
    if (body != null && body.isEmpty()) {
      body = null;
    }
  }

  private static String cut(String text, int max) {
    if (text.codePointCount(0, text.length()) <= max) {
      return text;
    }
    return text.substring(0, text.offsetByCodePoints(0, max));
  }
}
