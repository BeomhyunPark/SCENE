package app.scene.event.design.ai;

/**
 * The model that paints the picture of a design (DEC-190). The real one is {@link
 * OpenAiDesignPainter}; tests replace it, so no test reaches the OpenAI API. It gets the scene in
 * English and, to stay in the same world, an earlier picture of the same design. The event's name,
 * days, place and people never go to it: {@link DesignScene} checks the words.
 */
public interface DesignPainter {

  enum Shape {
    /** The poster, 1 : 1.41 as A4 and A3 are. */
    PORTRAIT("1088x1536"),
    /** Cards, the hall screen and name tags. */
    LANDSCAPE("1824x1024"),
    /** The banner. 3 : 1 is as wide as the model goes; the app shows a strip of it, 5.56 : 1. */
    BANNER("3072x1024"),
    /** The border of a sign, 1.41 : 1 as A4 and A5 lying down are. */
    SIGN("1536x1088"),
    /**
     * The booklet's cover lying open, as {@link DesignSpread} starts it: the back and the front.
     */
    COVER("2176x1536");

    private final String size;

    Shape(String size) {
      this.size = size;
    }

    public String size() {
      return size;
    }
  }

  /** {@code reference} is a JPEG or null. {@link #toString()} never carries it. */
  record Request(String scene, Shape shape, byte[] reference) {
    @Override
    public String toString() {
      return "Request[" + shape + ", reference=" + (reference != null) + "]";
    }
  }

  /** A JPEG and what it cost. */
  record Painting(byte[] jpeg, long inputTokens, long outputTokens) {
    @Override
    public String toString() {
      return "Painting[" + jpeg.length + " bytes]";
    }
  }

  /** No picture came back (timeout, API error, refused by the model's own rules). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Painting paint(Request request) throws Failure;
}
