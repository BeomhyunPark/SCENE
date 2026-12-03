package app.scene.space.organization;

import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Korean phone numbers for an organization's contact (DEC-097, #584). Hyphens and spaces are
 * optional on input; what is stored is one hyphenated form. Accepted: mobile {@code 010} (11
 * digits) and {@code 011·016–019} (10–11), Seoul {@code 02} (9–10), other area codes {@code 0xx}
 * (10–11), {@code 070} (11), {@code 0502–0508} (11–12), and {@code 15xx·16xx·18xx} representative
 * numbers (8). Anything else, including other separators, is not a phone number here.
 */
public final class KoreanPhoneNumbers {

  private static final String AREA =
      "031|032|033|041|042|043|044|051|052|053|054|055|061|062|063|064";
  private static final Pattern[] FORMS = {
    Pattern.compile("(010)(\\d{4})(\\d{4})"),
    Pattern.compile("(01[16789])(\\d{3,4})(\\d{4})"),
    Pattern.compile("(02)(\\d{3,4})(\\d{4})"),
    Pattern.compile("(" + AREA + ")(\\d{3,4})(\\d{4})"),
    Pattern.compile("(070)(\\d{4})(\\d{4})"),
    Pattern.compile("(050[2-8])(\\d{3,4})(\\d{4})"),
    Pattern.compile("(1[568]\\d{2})(\\d{4})"),
  };

  private KoreanPhoneNumbers() {}

  /** The hyphenated form, or empty when the input is not an accepted Korean phone number. */
  public static Optional<String> normalize(String raw) {
    if (raw == null) {
      return Optional.empty();
    }
    String digits = raw.strip().replace("-", "").replace(" ", "");
    if (digits.isEmpty() || !digits.chars().allMatch(c -> c >= '0' && c <= '9')) {
      return Optional.empty();
    }
    for (Pattern form : FORMS) {
      Matcher matcher = form.matcher(digits);
      if (matcher.matches()) {
        StringBuilder out = new StringBuilder(matcher.group(1));
        for (int i = 2; i <= matcher.groupCount(); i++) {
          out.append('-').append(matcher.group(i));
        }
        return Optional.of(out.toString());
      }
    }
    return Optional.empty();
  }
}
