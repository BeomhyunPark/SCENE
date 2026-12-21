package app.scene.event.lifecycle;

import java.util.List;
import java.util.Objects;

/**
 * The words one event uses (#1302, DEC-142): what the 또래 question asks ({@link Cohort}), what the
 * fourth slot of a day is called ({@link Meeting}), and what a group and its people are called
 * ({@link Group}). Stored on {@code events}, where NULL is the first value of each, the words every
 * event used before: 또래, 집회, 조. The kind of event only proposes them at create, on the screen; the
 * server reads the stored words and never the type (DEC-003).
 */
public record EventWords(Cohort cohort, Meeting meeting, Group group) {

  public static final EventWords DEFAULT =
      new EventWords(Cohort.COHORT, Meeting.GATHERING, Group.GROUP);

  public EventWords {
    Objects.requireNonNull(cohort);
    Objects.requireNonNull(meeting);
    Objects.requireNonNull(group);
  }

  /** What the base 또래 question asks, and how its answer is checked. */
  public enum Cohort {
    /** Last two digits of the birth year, as every event asked until #1302. */
    COHORT("또래", "출생연도 뒤 두 자리를 적어 주세요.", "예: 94", 2, 2, true),
    AGE("나이", "나이를 숫자로 적어 주세요.", "예: 6", 1, 2, true),
    GRADE("학년", null, "예: 초3", 1, 10, false),
    AFFILIATION("소속", null, "예: 청년부", 1, 50, false);

    public final String label;
    public final String description;
    public final String placeholder;
    public final int minLength;
    public final int maxLength;
    public final boolean digits;

    Cohort(
        String label,
        String description,
        String placeholder,
        int minLength,
        int maxLength,
        boolean digits) {
      this.label = label;
      this.description = description;
      this.placeholder = placeholder;
      this.minLength = minLength;
      this.maxLength = maxLength;
      this.digits = digits;
    }
  }

  /** The fourth slot of a day, after 아침·점심·저녁. */
  public enum Meeting {
    GATHERING("집회"),
    WORSHIP("예배"),
    SESSION("세션"),
    MEETING("모임");

    public final String word;

    Meeting(String word) {
      this.word = word;
    }
  }

  /** A group, its leader, its deputy and its members. */
  public enum Group {
    GROUP("조", "조장", "부조장", "조원"),
    CLASS("반", "교사", "보조 교사", "반원"),
    TEAM("팀", "팀장", "부팀장", "팀원");

    public final String word;
    public final String leader;
    public final String deputy;
    public final String member;

    Group(String word, String leader, String deputy, String member) {
      this.word = word;
      this.leader = leader;
      this.deputy = deputy;
      this.member = member;
    }

    /** Every group word, for the default names "1조", "1반", "1팀". */
    public static List<String> words() {
      return List.of(GROUP.word, CLASS.word, TEAM.word);
    }
  }

  /** The stored columns, NULL for the first value of each. */
  public static EventWords of(String cohort, String meeting, String group) {
    return new EventWords(
        cohort == null ? Cohort.COHORT : Cohort.valueOf(cohort),
        meeting == null ? Meeting.GATHERING : Meeting.valueOf(meeting),
        group == null ? Group.GROUP : Group.valueOf(group));
  }

  /**
   * The column value: NULL for the first value, so an event that never chose keeps reading NULL.
   */
  public String cohortColumn() {
    return cohort == Cohort.COHORT ? null : cohort.name();
  }

  public String meetingColumn() {
    return meeting == Meeting.GATHERING ? null : meeting.name();
  }

  public String groupColumn() {
    return group == Group.GROUP ? null : group.name();
  }

  /**
   * {@code word} with the particle that fits its last syllable: {@code 을/를}, {@code 이/가}, {@code
   * 은/는}, {@code 과/와}, {@code 으로/로}. {@code particle} is either form ("를" or "을").
   */
  public static String josa(String word, String particle) {
    char last = word.charAt(word.length() - 1);
    boolean hangul = last >= '가' && last <= '힣';
    int coda = hangul ? (last - '가') % 28 : 0;
    boolean closed = coda != 0;
    String out =
        switch (particle) {
          case "을", "를" -> closed ? "을" : "를";
          case "이", "가" -> closed ? "이" : "가";
          case "은", "는" -> closed ? "은" : "는";
          case "과", "와" -> closed ? "과" : "와";
          case "으로", "로" -> closed && coda != 8 ? "으로" : "로";
          default -> throw new IllegalArgumentException(particle);
        };
    return word + out;
  }
}
