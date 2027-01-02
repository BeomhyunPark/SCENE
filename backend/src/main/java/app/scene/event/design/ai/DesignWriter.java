package app.scene.event.design.ai;

import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * The art director of a design (DEC-190). It turns a careless line into scenes worth painting,
 * decides what a "고칠 점" means, and lays the event's words on the painted picture. The real one is
 * {@link AnthropicDesignWriter}; tests replace it, so no test reaches the Anthropic API. Only the
 * event's own facts go out, never a participant.
 */
public interface DesignWriter {

  /** What the event is, in words. Blank fields are unknown. */
  record Facts(
      String event,
      String type,
      String audience,
      String dates,
      String days,
      String place,
      String church) {}

  /** {@code wish}, {@code theme} and {@code verse} are what the operator typed, blank when not. */
  record BriefRequest(Facts facts, String wish, String theme, String verse, List<String> earlier) {}

  /**
   * One design to paint: the poster's title and the scene in English, upright, wide, very long and
   * gathered along the edges of a sign.
   */
  record Idea(String title, String scene, String wideScene, String bannerScene, String signScene) {}

  record Brief(List<Idea> ideas, long inputTokens, long outputTokens) {}

  /** 고치기: the painted poster, its letters as they are, and what the operator wants changed. */
  record FixRequest(
      Facts facts, String title, String verse, String letters, byte[] picture, String wish) {
    @Override
    public String toString() {
      return "FixRequest[" + picture.length + " bytes]";
    }
  }

  /** {@code repaint}: the picture itself changes, as {@code scene} says. Else only the letters. */
  record Fix(
      String title,
      boolean repaint,
      String scene,
      String wideScene,
      String bannerScene,
      String signScene,
      String note,
      long inputTokens,
      long outputTokens) {}

  /**
   * {@code wide}: the card and the name tag's top on the landscape picture and the banner on {@code
   * banner}, else the poster on the portrait one. {@code before} is JSON: for a poster changed or
   * laid again, its letters so far; for the wide ones, the poster's letters to follow. {@code laid}
   * is the picture with the letters on it as the screen drew them, when {@code notes} says what
   * went wrong.
   */
  record LettersRequest(
      boolean wide,
      Facts facts,
      String title,
      String verse,
      byte[] picture,
      byte[] banner,
      byte[] laid,
      String before,
      String wish,
      List<String> notes) {
    @Override
    public String toString() {
      return "LettersRequest[wide=" + wide + ", " + picture.length + " bytes]";
    }
  }

  /** The letters as the model wrote them; {@link DesignLetters} checks them. */
  record Letters(JsonNode letters, long inputTokens, long outputTokens) {}

  /** No usable answer (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Brief brief(BriefRequest request) throws Failure;

  Fix fix(FixRequest request) throws Failure;

  Letters letters(LettersRequest request) throws Failure;
}
