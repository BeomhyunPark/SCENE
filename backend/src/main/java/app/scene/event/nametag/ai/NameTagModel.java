package app.scene.event.nametag.ai;

import java.util.List;

/**
 * One call to the model that drafts name-tag layouts (명찰 편집기 #990, DEC-119 Follow-up §6). The real
 * one is {@link AnthropicNameTagModel}; tests replace it, so no test reaches the Anthropic API.
 *
 * <p>No participant data ever goes out: a reference request carries only the photos the operator
 * chose and the card size; a suggest request carries the event name, the organization name, the
 * card size, and the theme and phrase the operator typed.
 */
public interface NameTagModel {

  /** "AI로 레퍼런스 따라 만들기": photos of an existing tag (front, and back when given). */
  record ReferenceRequest(List<Image> images, double widthMm, double heightMm) {
    public ReferenceRequest {
      images = List.copyOf(images);
    }
  }

  /** "AI로 명찰 만들기": layouts from the event's words. Blank theme or phrase: none typed. */
  record SuggestRequest(
      String eventName,
      String spaceName,
      String theme,
      String phrase,
      String eventType,
      String audience,
      boolean groupsOn,
      double widthMm,
      double heightMm) {}

  /** One photo, base64. {@link #toString()} never carries the data. */
  record Image(String mediaType, String base64, int bytes) {
    @Override
    public String toString() {
      return "Image[" + mediaType + ", " + bytes + " bytes]";
    }
  }

  /**
   * One element as the model wrote it. Every field is present; the code reads only the ones the
   * type uses and checks them against the template schema ({@link NameTagDrafts}).
   */
  record Element(
      String type,
      double x,
      double y,
      double w,
      double h,
      String text,
      String font,
      double size,
      int weight,
      String color,
      double letterSpacing,
      String align,
      boolean fit,
      String imageRole,
      String fill) {}

  record Side(String background, List<Element> elements) {}

  record Draft(String name, Side front, Side back) {}

  record Reply(List<Draft> drafts, long inputTokens, long outputTokens) {}

  /** The call did not give usable drafts (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply reference(ReferenceRequest request) throws Failure;

  Reply suggest(SuggestRequest request) throws Failure;
}
