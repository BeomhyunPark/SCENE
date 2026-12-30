package app.scene.event.oneline;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Finds the people a line names from the roster and takes their names out of the text before it
 * goes to the model (DEC-179, DEC-193). "김하늘" and "하늘이" both name 김하늘; a word counts only when
 * nothing but a title ("하늘 자매") and particles ("하늘이랑") follows it, so "은혜관" does not name 김은혜. What
 * stands right before the name ("88 하늘", "3조 하늘") picks among people of the same name.
 */
public final class OneLineNames {

  /** One roster person as far as finding them goes. {@code group} is null without a group. */
  public record Person(UUID participantId, String name, String cohort, String group) {}

  /** One name of the line and everyone it may mean, in roster order; never empty. */
  public record Found(String word, List<Person> people) {}

  /** The names in the order they are written, each word once. */
  public record Result(List<Found> names, Pattern pattern) {}

  private static final Pattern HANGUL = Pattern.compile("[가-힣]+");

  private static final String TITLES =
      "님|씨|군|양|형|누나|언니|오빠|형제|자매|학생|청년|집사|권사|장로|전도사|목사|강도사|사모|간사|선교사|선생|교사|쌤|조장|부조장|팀장|리더|회장|부장|총무";

  private static final String PARTICLES =
      "이가|이는|이를|이도|이의|이와|이랑|이만|이네|이한테|이에게|이하고|이까지|이부터|이야|이도요"
          + "|가|이|는|은|를|을|도|의|와|과|랑|만|네|한테|에게|하고|까지|부터|께서|께|아|야|요";

  /** What may stand between a name and the end of its word. */
  private static final String TAIL =
      "(?=(?:이)?(?:\\s?(?:" + TITLES + ")(?:님)?)?(?:" + PARTICLES + ")?(?![가-힣]))";

  private OneLineNames() {}

  /** The names {@code text} has. A full name wins over a given name at the same place. */
  public static Result find(String text, Collection<Person> roster) {
    return find(text, roster, true);
  }

  /** {@code given} false finds full names only, for a title that may use a given name as a word. */
  public static Result find(String text, Collection<Person> roster, boolean given) {
    Map<String, List<Person>> byWord = new LinkedHashMap<>();
    for (Person person : roster) {
      List<String> words = words(person.name());
      for (String word : given ? words : words.stream().limit(1).toList()) {
        byWord.computeIfAbsent(word, w -> new ArrayList<>()).add(person);
      }
    }
    // Only the words that occur at all go into the pattern: a roster can have hundreds of names.
    List<String> present =
        byWord.keySet().stream()
            .filter(text::contains)
            .sorted((a, b) -> Integer.compare(b.length(), a.length()))
            .toList();
    if (present.isEmpty()) {
      return new Result(List.of(), null);
    }
    Pattern pattern =
        Pattern.compile(
            "(?<![가-힣A-Za-z])(?:"
                + String.join("|", present.stream().map(Pattern::quote).toList())
                + ")"
                + TAIL);
    Map<String, Found> found = new LinkedHashMap<>();
    Matcher matcher = pattern.matcher(text);
    while (matcher.find()) {
      String word = matcher.group();
      List<Person> people = byWord.get(word);
      Found narrowed = new Found(word, narrow(people, text.substring(0, matcher.start())));
      // The same word again: the more exact of the two mentions counts.
      found.merge(word, narrowed, (a, b) -> b.people().size() < a.people().size() ? b : a);
    }
    return new Result(List.copyOf(found.values()), pattern);
  }

  /** {@code text} with each found name replaced by {@code token} of its word. */
  public static String replace(String text, Result result, Map<String, String> tokens) {
    if (result.pattern() == null) {
      return text;
    }
    return result
        .pattern()
        .matcher(text)
        .replaceAll(match -> Matcher.quoteReplacement(tokens.get(match.group())));
  }

  /**
   * The full name, and for a Korean name of three or four syllables the name without the family's.
   */
  private static List<String> words(String name) {
    String full = name == null ? "" : name.strip();
    if (full.length() < 2) {
      return List.of();
    }
    if (HANGUL.matcher(full).matches() && (full.length() == 3 || full.length() == 4)) {
      return List.of(full, full.substring(1));
    }
    return List.of(full);
  }

  private static List<Person> narrow(List<Person> people, String before) {
    if (people.size() < 2) {
      return people;
    }
    String compact = before.replaceAll("\\s+", "");
    List<Person> near =
        people.stream()
            .filter(
                person ->
                    endsWith(compact, person.group())
                        || endsWith(compact, person.cohort())
                        || endsWith(
                            compact, person.cohort() == null ? null : person.cohort() + "또래"))
            .toList();
    return near.isEmpty() ? people : near;
  }

  private static boolean endsWith(String before, String word) {
    if (word == null || word.isBlank()) {
      return false;
    }
    String compact = word.replaceAll("\\s+", "");
    int at = before.length() - compact.length();
    return before.endsWith(compact)
        && (at == 0
            || !(Character.isDigit(before.charAt(at - 1)) && Character.isDigit(compact.charAt(0))));
  }
}
