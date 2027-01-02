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

  /** The booklet carries on from the picture's edge, so a printed border breaks it. */
  private static final String FULL_BLEED =
      "Full bleed: the scene runs past all four edges, with no border, frame, margin or paper edge. ";

  /** The app shows the middle of its height only, and lays the words where it is calm. */
  private static final String BANNER =
      "Extremely long 3:1 panorama for a street banner, full of life from the far left edge to the"
          + " far right edge, no text, no letters, no numbers, no logo anywhere. The reference picture"
          + " is the poster of the same series: keep its subject, medium, palette, light and texture,"
          + " and compose a new scene of that world, drawn smaller. Only the middle band between 25%"
          + " and 75% of the height will be visible: faces, whole people and every important object"
          + " fit completely inside it, with only more sky, water, ground or texture above and below. ";

  /** Turns a wide scene, which keeps its left half empty, into one that fills both ends. */
  private static final String SPREAD =
      "Keep the world of the scene below, but throw away its composition and its sizes: ignore every"
          + " remark there about the subject filling one half, the other half being empty, or room for"
          + " a title. One continuous place runs unbroken across the full width. At the far right end"
          + " stands the main character, inside the rightmost 28% of the width. At the far left end,"
          + " inside the leftmost 20%, a second, equally detailed point of interest from the same"
          + " story: the character's own tail or back, its friends, where it came from, or where it is"
          + " going. Something low crosses the whole picture and connects the two, such as a path, a"
          + " horizon, waves or a trail of small things. The wide middle is calm but never blank: the"
          + " same place carries on with soft, even, low-contrast texture and nothing large. Scene: ";

  /** The app prints the room, the vehicle or the place in the middle of it. */
  private static final String SIGN =
      "Landscape A4 sheet for a door sign: an illustration whose things stay around the edges and"
          + " leave the middle calm, no text, no letters, no numbers, no logo anywhere. The reference"
          + " picture is the poster of the same series: keep its subject, medium, palette, light and"
          + " texture. Fully painted and opaque everywhere, never transparent, never faded to white."
          + " Things from the scene grow in from all four edges and gather thickest in the corners;"
          + " they stay within the outer 14% of the width on each side and the outer 16% of the"
          + " height at the top and bottom. The whole middle is covered by the scene's own ground"
          + " color, solid and even, with no object, pattern, shadow or gradient, because words will"
          + " be printed there. No panel, card, box, frame line or paper edge separates the middle"
          + " from the edges: the same ground shows between the drawn things. Full bleed: the drawing"
          + " runs off all four edges. ";

  /** The reference is {@link DesignSpread}'s. The app keeps the left half of what comes back. */
  static final String COVER =
      "Wraparound book cover lying open, one continuous illustration, no text, no letters, no"
          + " numbers, no logo anywhere. The reference picture is this illustration half done. Its"
          + " right half is finished: keep every object, size, place, line and color there exactly as"
          + " it is, pixel for pixel. Its left half is only a blurred smear of color: paint over it"
          + " completely, in the same medium, palette, light, texture and sharpness as the right half."
          + " The left half is what one would see by turning the head to the left in the same place:"
          + " the same horizon, ground, water, sky and ornament carry on, and everything that touches"
          + " the middle line goes on across it without a break or a jump. It is a new part of the"
          + " place, never a mirror image or a copy of the right half, and it has no second main"
          + " character, only smaller things of the same story, calmer than the right half. The lowest"
          + " fifth of the left half is the calmest part, even in color and tone. No book, spine, fold,"
          + " line, shadow or seam in the middle. "
          + FULL_BLEED.strip();

  /** Turns a wide scene into one that leaves its middle empty. */
  private static final String GATHER =
      "Keep the world of the scene below, but throw away its composition and its sizes: take its"
          + " characters, plants, objects and weather apart and set them, small, along the edges and"
          + " in the corners. Scene: ";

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

  /** {@code scene} is null for a draft made before banners had a scene: {@code wide} is spread. */
  static String banner(String scene, String wide) {
    return BANNER + FULL_BLEED + (scene == null ? SPREAD + clean(wide) : clean(scene));
  }

  /** {@code scene} is null for a draft made before signs had a scene: {@code wide} is gathered. */
  static String sign(String scene, String wide) {
    return SIGN + (scene == null ? GATHER + clean(wide) : clean(scene));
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
