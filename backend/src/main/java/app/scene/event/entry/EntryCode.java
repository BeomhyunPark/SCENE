package app.scene.event.entry;

import java.security.SecureRandom;
import java.util.Locale;
import java.util.Optional;
import java.util.random.RandomGenerator;

/**
 * Six characters from 31 letters and digits; 0, O, 1, I and L are left out because they read alike
 * on a poster. About 887 million codes, so guessing one is slow behind the miss limit.
 */
final class EntryCode {

  static final String ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  static final int LENGTH = 6;

  private static final RandomGenerator RANDOM = new SecureRandom();

  private EntryCode() {}

  static String next() {
    return next(RANDOM);
  }

  static String next(RandomGenerator random) {
    StringBuilder code = new StringBuilder(LENGTH);
    for (int i = 0; i < LENGTH; i++) {
      code.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
    }
    return code.toString();
  }

  /** The stored form of a typed code: upper case, or empty when it cannot be a code. */
  static Optional<String> normalize(String typed) {
    if (typed == null) {
      return Optional.empty();
    }
    String code = typed.trim().toUpperCase(Locale.ROOT);
    if (code.length() != LENGTH) {
      return Optional.empty();
    }
    for (int i = 0; i < code.length(); i++) {
      if (ALPHABET.indexOf(code.charAt(i)) < 0) {
        return Optional.empty();
      }
    }
    return Optional.of(code);
  }
}
