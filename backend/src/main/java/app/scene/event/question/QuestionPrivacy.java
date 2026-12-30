package app.scene.event.question;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What of a participant's question may go to the AI (DEC-188 §3). A question about health does not
 * go at all; in any other, names on the roster and long numbers are taken out before phone numbers
 * and email addresses are. It works on words, so health told in other words is not caught.
 */
final class QuestionPrivacy {

  static final String NAME = "[이름]";
  static final String NUMBER = "[번호]";

  /** "약" only as a word of its own: 예약, 약속 and 약도 are no medicine. */
  private static final Pattern HEALTH =
      Pattern.compile(
          "알레르기|알러지|건강|질병|질환|병력|지병|병원|복용|투약|처방|진단|증상|수술|치료|통증|감염"
              + "|임신|임산부|장애|정신과|우울|공황|당뇨|천식|아토피|뇌전증|발작|휠체어|깁스|목발|독감|코로나"
              + "|다쳤|다쳐|다친|아파(?!트)|아프|아픈|아팠"
              + "|(?<![가-힣])약(?:을|은|이|만)?(?![가-힣])");

  /** 주민등록번호, 계좌번호 and the like. A date with hyphens has eight digits. */
  private static final Pattern LONG_NUMBER =
      Pattern.compile("(?<![0-9])[0-9](?:-?[0-9]){9,}(?![0-9])");

  private static final Pattern HANGUL = Pattern.compile("[가-힣]{3,4}");

  /** A given name counts as one only with a title or a particle after it, or nothing. */
  private static final String AFTER_GIVEN =
      "(?=(?:이)?(?:\\s?(?:님|씨|형|누나|언니|오빠|형제|자매|학생|청년|집사|권사|장로|전도사|목사|사모|간사|선생|교사|쌤|조장|팀장)(?:님)?)?"
          + "(?:이가|이는|이를|이도|이의|이와|이랑|이한테|이에게|이하고|가|이|는|은|를|을|도|의|와|과|랑|만|네|한테|에게|하고|께서|께|아|야)?요?"
          + "(?![가-힣]))";

  private QuestionPrivacy() {}

  static boolean aboutHealth(String body) {
    return HEALTH.matcher(body).find();
  }

  /**
   * {@code body} without roster names and long numbers. Contacts are the caller's (ContactMask).
   */
  static String hide(String body, Collection<String> roster) {
    Set<String> full = new LinkedHashSet<>();
    Set<String> given = new LinkedHashSet<>();
    for (String raw : roster) {
      String name = raw == null ? "" : raw.strip();
      if (name.length() < 2) {
        continue;
      }
      if (body.contains(name)) {
        // A name of two letters may be part of another word; a longer one hardly is.
        (name.length() > 2 ? full : given).add(name);
      }
      if (HANGUL.matcher(name).matches() && body.contains(name.substring(1))) {
        given.add(name.substring(1));
      }
    }
    String out = replace(body, full, "", "");
    out = replace(out, given, "(?<![가-힣A-Za-z])", AFTER_GIVEN);
    return LONG_NUMBER.matcher(out).replaceAll(Matcher.quoteReplacement(NUMBER));
  }

  private static String replace(String text, Set<String> names, String before, String after) {
    if (names.isEmpty()) {
      return text;
    }
    List<String> longest =
        names.stream()
            .sorted((a, b) -> Integer.compare(b.length(), a.length()))
            .map(Pattern::quote)
            .toList();
    return Pattern.compile(before + "(?:" + String.join("|", longest) + ")" + after)
        .matcher(text)
        .replaceAll(Matcher.quoteReplacement(NAME));
  }
}
