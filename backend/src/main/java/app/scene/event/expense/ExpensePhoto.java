package app.scene.event.expense;

/** A receipt photo as stored. {@link #toString()} never carries the bytes. */
public record ExpensePhoto(String mediaType, byte[] data) {
  @Override
  public String toString() {
    return "ExpensePhoto[" + mediaType + ", " + (data == null ? 0 : data.length) + " bytes]";
  }
}
