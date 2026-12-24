package app.scene.watch;

/** Hides a person's name before it leaves the server (#1392): 김하늘 is 김*늘, 김솔 is 김*. */
final class NameMask {

  static String mask(String name) {
    int[] letters = name.strip().codePoints().toArray();
    if (letters.length <= 1) {
      return "*";
    }
    StringBuilder masked = new StringBuilder().appendCodePoint(letters[0]);
    if (letters.length == 2) {
      return masked.append('*').toString();
    }
    return masked
        .append("*".repeat(letters.length - 2))
        .appendCodePoint(letters[letters.length - 1])
        .toString();
  }

  private NameMask() {}
}
