package app.scene.event.retrospective;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Takes people's names out of a retrospective before it goes to the model (#1202, 사용자 2026-12-14
 * "이름은 빼야지"). Known names (the event's participants, the space's members) are replaced wherever
 * they appear, and for a Korean name of three or four syllables its given name too ("김철수" and
 * "철수"). A word of two to four syllables right before a title or honorific ("민지 간사님", "준호형") is
 * taken as a name even when it is not on any list. Masking a word that was not a name only costs
 * the model a word, so the rules lean that way.
 */
public final class NameMask {

  public static final String TOKEN = "[이름]";

  private static final Pattern HANGUL = Pattern.compile("[가-힣]+");
  private static final String TITLES = "님|씨|형|누나|언니|오빠|전도사|목사|간사|집사|권사|장로|선생|쌤|조장|팀장|리더";
  private static final Pattern BEFORE_TITLE =
      Pattern.compile("(?<![가-힣])([가-힣]{2,4}?)(?=\\s?(?:" + TITLES + "))");

  /**
   * Not a name: a title itself or a word ending in one ("목사", "담임목사"), or a word that only says
   * which title ("담임 목사", "청년부 간사").
   */
  private static final Pattern IS_TITLE =
      Pattern.compile(".*(?:" + TITLES + ")|담임|부목|원로|협동|전임|교육|청년|청년부|찬양|예배|총무|회계|학생|교회|우리|담당");

  private NameMask() {}

  public static String mask(String text, Collection<String> names) {
    Set<String> words = new LinkedHashSet<>();
    for (String name : names) {
      String n = name == null ? "" : name.strip();
      if (n.length() < 2) {
        continue;
      }
      words.add(n);
      if (HANGUL.matcher(n).matches() && (n.length() == 3 || n.length() == 4)) {
        words.add(n.substring(1));
      }
    }
    List<String> longestFirst = new ArrayList<>(words);
    longestFirst.sort(Comparator.comparingInt(String::length).reversed());
    String out = text;
    for (String word : longestFirst) {
      out = out.replace(word, TOKEN);
    }
    return BEFORE_TITLE
        .matcher(out)
        .replaceAll(
            match ->
                IS_TITLE.matcher(match.group(1)).matches()
                    ? Matcher.quoteReplacement(match.group(1))
                    : Matcher.quoteReplacement(TOKEN));
  }
}
