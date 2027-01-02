package app.scene.event.design.ai;

import java.util.regex.Pattern;

/**
 * The words that go to the picture model. Every picture is asked for without letters, because the
 * app lays the event's own words on it. The scene Claude wrote is English, so anything in Korean
 * left in it (a church, a place, a person) and long numbers (a year, a phone) are cut before it
 * leaves (DEC-190: names and days are never sent to OpenAI).
 */
final class DesignScene {

  static final int MAX = 2400;

  private static final Pattern KOREAN = Pattern.compile("[\\p{IsHangul}]+");
  private static final Pattern CONTACT = Pattern.compile("\\S*@\\S+|https?://\\S+");
  private static final Pattern NUMBERS = Pattern.compile("\\d[\\d.,:/-]{2,}");

  /**
   * The booklet and the signs carry on from the picture's edge, so a printed border breaks them.
   */
  private static final String FULL_BLEED =
      "Full bleed: the scene runs past all four edges, with no border, frame, margin or paper edge. ";

  /** The strip the app shows is the middle of the picture, and its words stand on it. */
  private static final String BANNER =
      "Panoramic banner illustration, three times as wide as it is high, no text, no letters, no"
          + " numbers, no logo anywhere. The reference picture is the poster of the same series: keep"
          + " its subject, medium, palette, light and texture, and let that world run the whole width,"
          + " from the far left edge to the far right edge. ";

  private DesignScene() {}

  static String portrait(String scene) {
    return "Vertical poster illustration, no text, no letters, no numbers, no logo anywhere. "
        + FULL_BLEED
        + clean(scene);
  }

  static String landscape(String scene) {
    return "Wide landscape illustration, no text, no letters, no numbers, no logo anywhere. "
        + "The reference picture is the poster of the same series: keep its subject, medium,"
        + " palette, light and texture, and compose a new wide scene of that world. "
        + FULL_BLEED
        + clean(scene);
  }

  static String banner(String scene) {
    return BANNER + FULL_BLEED + clean(scene);
  }

  static String repaint(String change) {
    return "Repaint the reference poster illustration with this change, and keep everything else of"
        + " its subject, medium, palette and composition. No text, no letters, no numbers, no logo"
        + " anywhere. "
        + FULL_BLEED
        + clean(change);
  }

  static String clean(String scene) {
    String text = CONTACT.matcher(scene).replaceAll(" ");
    text = KOREAN.matcher(text).replaceAll(" ");
    text = NUMBERS.matcher(text).replaceAll(" ");
    text = text.replaceAll("\\s+", " ").strip();
    return text.length() > MAX ? text.substring(0, MAX) : text;
  }
}
