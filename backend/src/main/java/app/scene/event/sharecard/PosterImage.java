package app.scene.event.sharecard;

/** One stored JPEG. {@link #toString()} never carries the bytes. */
public record PosterImage(byte[] data) {
  @Override
  public String toString() {
    return "PosterImage[" + (data == null ? 0 : data.length) + " bytes]";
  }
}
