package app.scene.event.notice;

/** A notice photo as stored, a JPEG. {@link #toString()} never carries the bytes. */
public record NoticePhoto(byte[] data) {
  @Override
  public String toString() {
    return "NoticePhoto[" + (data == null ? 0 : data.length) + " bytes]";
  }
}
