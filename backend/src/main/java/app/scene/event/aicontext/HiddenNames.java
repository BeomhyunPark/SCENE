package app.scene.event.aicontext;

import app.scene.event.notice.polish.ContactMask;
import app.scene.event.oneline.OneLineNames;
import app.scene.event.oneline.OneLineNames.Found;
import app.scene.event.oneline.OneLineNames.Person;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Takes the names of the roster and of the operators out of everything that goes to the model
 * (DEC-163 §4, DEC-193) and knows whom a token means when the reply comes back. The same word is
 * the same token in the whole request. Phone numbers and emails go too.
 */
public final class HiddenNames {

  /** A title at least this long keeps its words in an ask that quotes it. */
  private static final int TITLE_MIN = 4;

  private static final Pattern TOKEN = Pattern.compile("\\[사람[0-9]+\\]");

  /** What a token stands for: the word as written and everyone it may mean. */
  public record Named(String word, List<UUID> participants, List<UUID> operators) {}

  private final List<Person> everyone = new ArrayList<>();
  private final Set<UUID> operators = new LinkedHashSet<>();
  private final Map<String, String> byWord = new LinkedHashMap<>();
  private final Map<String, Named> byToken = new HashMap<>();
  private final ContactMask contacts = new ContactMask();

  public HiddenNames(Collection<Person> participants, Map<UUID, String> operatorNames) {
    everyone.addAll(participants);
    operatorNames.forEach(
        (id, name) -> {
          operators.add(id);
          everyone.add(new Person(id, name, null, null));
        });
  }

  /**
   * What an operator wrote, without names. A title of the event it quotes stays as it is, so "은혜의
   * 시간" is still the item of the schedule when someone is called 김은혜.
   */
  public String mask(String text, Collection<String> titles) {
    Map<String, String> kept = new LinkedHashMap<>();
    String out = text;
    for (String title : titles) {
      if (title.length() >= TITLE_MIN && out.contains(title) && plain(title).equals(title)) {
        String mark = Character.toString((char) (0xE000 + kept.size()));
        kept.put(mark, title);
        out = out.replace(title, mark);
      }
    }
    out = replace(out, OneLineNames.find(out, everyone));
    for (Map.Entry<String, String> mark : kept.entrySet()) {
      out = out.replace(mark.getKey(), mark.getValue());
    }
    return contacts.mask(out);
  }

  /** A line of the event without the full names it holds. */
  public String plain(String line) {
    return contacts.mask(replace(line, OneLineNames.find(line, everyone, false)));
  }

  /** {@code token} as the reply gives it back, or null. */
  public Named named(String token) {
    return token == null ? null : byToken.get(token.strip());
  }

  /** Puts the words back in what the reply says. */
  public String unmask(String text) {
    Matcher matcher = TOKEN.matcher(text);
    StringBuilder out = new StringBuilder();
    while (matcher.find()) {
      Named named = byToken.get(matcher.group());
      matcher.appendReplacement(
          out, Matcher.quoteReplacement(named == null ? matcher.group() : named.word()));
    }
    matcher.appendTail(out);
    return contacts.unmask(out.toString());
  }

  /** Every participant {@code text} may name. */
  public Set<UUID> participantsIn(String text) {
    Set<UUID> out = new LinkedHashSet<>();
    for (Found found : OneLineNames.find(text, everyone).names()) {
      for (Person person : found.people()) {
        if (!operators.contains(person.participantId())) {
          out.add(person.participantId());
        }
      }
    }
    return out;
  }

  private String replace(String text, OneLineNames.Result result) {
    if (result.names().isEmpty()) {
      return text;
    }
    for (Found found : result.names()) {
      if (!byWord.containsKey(found.word())) {
        String token = "[사람" + (byWord.size() + 1) + "]";
        byWord.put(found.word(), token);
        byToken.put(token, named(found));
      }
    }
    return OneLineNames.replace(text, result, byWord);
  }

  private Named named(Found found) {
    List<UUID> participants = new ArrayList<>();
    List<UUID> operatorIds = new ArrayList<>();
    for (Person person : found.people()) {
      (operators.contains(person.participantId()) ? operatorIds : participants)
          .add(person.participantId());
    }
    return new Named(found.word(), participants, operatorIds);
  }
}
