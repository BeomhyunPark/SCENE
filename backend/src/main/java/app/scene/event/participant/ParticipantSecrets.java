package app.scene.event.participant;

import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Optional;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * The secret of the exception path (DEC-121 §5): the birth date of a participant who applies and
 * signs in without Kakao. Only the bcrypt hash is stored. The raw value never goes to a response, a
 * log, or audit. Also the phone key and name folding that identify a participant (DEC-078 §1).
 */
@Component
@EnableConfigurationProperties(ParticipantProperties.class)
public class ParticipantSecrets {

  private static final LocalDate EARLIEST = LocalDate.of(1900, 1, 1);

  private final BCryptPasswordEncoder encoder;
  private final String dummyHash;

  public ParticipantSecrets(ParticipantProperties properties) {
    this.encoder = new BCryptPasswordEncoder(properties.bcryptStrength());
    this.dummyHash = encoder.encode("00000000-not-a-date");
  }

  /**
   * The birth date as eight digits {@code YYYYMMDD}, or empty unless the text is exactly eight
   * digits naming a real day from 1900-01-01 to {@code today}.
   */
  public static Optional<String> birthDate(String text, LocalDate today) {
    if (text == null || text.length() != 8) {
      return Optional.empty();
    }
    for (int i = 0; i < 8; i++) {
      char c = text.charAt(i);
      if (c < '0' || c > '9') {
        return Optional.empty();
      }
    }
    LocalDate date;
    try {
      date =
          LocalDate.of(
              Integer.parseInt(text.substring(0, 4)),
              Integer.parseInt(text.substring(4, 6)),
              Integer.parseInt(text.substring(6, 8)));
    } catch (DateTimeException exception) {
      return Optional.empty();
    }
    if (date.isBefore(EARLIEST) || date.isAfter(today)) {
      return Optional.empty();
    }
    return Optional.of(text);
  }

  public String hash(String secret) {
    return encoder.encode(secret);
  }

  /**
   * Compares in constant work: a missing hash is checked against a dummy so a missing participant,
   * or one who applied with Kakao, takes as long as a wrong date.
   */
  public boolean matches(String secret, String storedHash) {
    if (secret == null) {
      encoder.matches("", dummyHash);
      return false;
    }
    if (storedHash == null) {
      encoder.matches(secret, dummyHash);
      return false;
    }
    return encoder.matches(secret, storedHash);
  }

  /** Digits of a phone text. */
  public static String digits(String phone) {
    if (phone == null) {
      return "";
    }
    StringBuilder out = new StringBuilder(phone.length());
    for (int i = 0; i < phone.length(); i++) {
      char c = phone.charAt(i);
      if (c >= '0' && c <= '9') {
        out.append(c);
      }
    }
    return out.toString();
  }

  /** The stored identity key of a phone: SHA-256 hex of its digits (DEC-078 §1). */
  public static String phoneKey(String phone) {
    return Digests.sha256Hex(digits(phone));
  }

  /**
   * The name a participant is told apart by in an event (DEC-130): Unicode NFC, ASCII whitespace
   * removed, lower case, so "김 하늘", "김하늘 " and "김하늘" are one person. Stored as {@code
   * participants.name_key}; V65 fills existing rows with the same folding in SQL.
   */
  public static String nameKey(String name) {
    if (name == null) {
      return "";
    }
    String folded = Normalizer.normalize(name, Normalizer.Form.NFC);
    StringBuilder out = new StringBuilder(folded.length());
    for (int i = 0; i < folded.length(); i++) {
      char c = folded.charAt(i);
      if (c != ' ' && c != '\t' && c != '\n' && c != '\r' && c != '\f' && c != 0x0B) {
        out.append(c);
      }
    }
    return out.toString().toLowerCase(Locale.ROOT);
  }

  /** Whether two names are the same person's name in an event (DEC-130). */
  public static boolean sameName(String left, String right) {
    return nameKey(left).equals(nameKey(right));
  }

  /** Trims and folds inner whitespace so "김 하늘" and "김 하늘 " compare equal. */
  public static String normalizeName(String name) {
    return name == null ? "" : name.strip().replaceAll("\\s+", " ");
  }
}
