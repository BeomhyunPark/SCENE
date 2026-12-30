package app.scene.event.form.importer;

import app.scene.event.form.FieldRules;
import app.scene.event.form.FormNotice;
import app.scene.event.form.FormSetup;
import app.scene.event.lifecycle.EventWords;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

/**
 * A form the model read, after the code's check (DEC-175): every question here can be saved as the
 * app saves questions. What does not hold is made simpler, never guessed: a choice without choices
 * becomes a written answer, a condition that points at nothing goes and leaves the question
 * optional.
 */
public record ImportedForm(String notice, List<Question> questions) {

  /** More than any form people fill in, and well under the 100 a form holds. */
  static final int QUESTIONS_MAX = 60;

  private static final Set<String> TYPES =
      Set.of(
          "SHORT_TEXT",
          "LONG_TEXT",
          "SINGLE_CHOICE",
          "MULTI_CHOICE",
          "DROPDOWN",
          "DATE",
          "NUMBER",
          "PHONE",
          "CONSENT");
  private static final Set<String> CHOICES = Set.of("SINGLE_CHOICE", "MULTI_CHOICE", "DROPDOWN");
  private static final Set<String> YES = Set.of("예", "네");
  private static final Set<String> NO = Set.of("아니요", "아니오");
  private static final String YES_WORD = "예";
  private static final String NO_WORD = "아니요";

  /** What the app already asks on its own, or through the form's setup. */
  public enum Use {
    NAME,
    PHONE,
    COHORT,
    GENDER,
    UNIT,
    ATTENDANCE,
    LODGING,
    TRANSPORT,
    CONSENT;

    /** Asked in several questions of the old form, in one place of the app. */
    boolean merges() {
      return this == ATTENDANCE || this == LODGING || this == TRANSPORT || this == CONSENT;
    }
  }

  public enum Transport {
    GROUP_BUS,
    CAR,
    PUBLIC_TRANSIT
  }

  /** Asked only after one of {@code answers} to the earlier {@code question}. */
  public record When(int question, List<String> answers) {}

  /**
   * One question. {@code type} is a question type of the app, or {@code PHONE} (a short text in the
   * phone format) or {@code CONSENT} (a yes/no in the consent style).
   */
  public record Question(
      int number,
      String label,
      String description,
      String type,
      boolean required,
      List<String> options,
      boolean allowOther,
      Use use,
      List<Transport> transport,
      When when) {}

  /** {@code contacts} puts the operator's own phone numbers back, or takes out read ones. */
  public static ImportedForm check(
      FormImportModel.Reply reply, EventWords.Cohort cohort, UnaryOperator<String> contacts) {
    List<Question> out = new ArrayList<>();
    Map<Integer, Question> byModelNumber = new HashMap<>();
    Set<Use> taken = EnumSet.noneOf(Use.class);
    List<FormImportModel.Question> read = reply.questions() == null ? List.of() : reply.questions();
    for (FormImportModel.Question raw : read) {
      if (out.size() == QUESTIONS_MAX) {
        break;
      }
      Question question = question(raw, out.size() + 1, cohort, taken, byModelNumber, contacts);
      if (question == null) {
        continue;
      }
      out.add(question);
      if (question.use() != null) {
        taken.add(question.use());
      }
      if (raw.number() != null) {
        byModelNumber.putIfAbsent(raw.number(), question);
      }
    }
    return new ImportedForm(
        cut(contacts.apply(text(reply.notice())), FormNotice.MAX), List.copyOf(out));
  }

  private static Question question(
      FormImportModel.Question raw,
      int number,
      EventWords.Cohort cohort,
      Set<Use> taken,
      Map<Integer, Question> earlier,
      UnaryOperator<String> contacts) {
    String label = line(raw.label(), contacts, FieldRules.LABEL_MAX);
    if (label.isEmpty()) {
      return null;
    }
    String type = TYPES.contains(text(raw.type())) ? text(raw.type()) : "SHORT_TEXT";
    boolean allowOther = Boolean.TRUE.equals(raw.allowOther());
    List<String> options = new ArrayList<>();
    if (CHOICES.contains(type)) {
      for (String option : raw.options() == null ? List.<String>of() : raw.options()) {
        String name = line(option, contacts, FieldRules.OPTION_LABEL_MAX);
        // A dropdown takes no written answer, so there 기타 stays a choice of its own.
        if (!type.equals("DROPDOWN") && isOther(name)) {
          allowOther = true;
        } else if (!name.isEmpty()
            && !options.contains(name)
            && options.size() < FieldRules.OPTIONS_MAX) {
          options.add(name);
        }
      }
      if (options.isEmpty()) {
        type = "SHORT_TEXT";
      } else if (!type.equals("MULTI_CHOICE") && !allowOther && yesOrNo(options)) {
        type = "YES_NO";
        options.clear();
      }
    }
    allowOther = allowOther && (type.equals("SINGLE_CHOICE") || type.equals("MULTI_CHOICE"));

    List<Transport> transport = transport(raw.transport());
    Use use = use(raw.use(), label, type, options, transport, cohort, taken);
    When when = when(raw, earlier, contacts);
    boolean lost = when == null && raw.whenQuestion() != null && raw.whenQuestion() > 0;
    return new Question(
        number,
        label,
        cut(contacts.apply(text(raw.description())), FieldRules.DESCRIPTION_MAX),
        type,
        // Asked of everyone now, so nobody it is not for has to answer.
        Boolean.TRUE.equals(raw.required()) && !lost,
        List.copyOf(options),
        allowOther,
        use,
        use == Use.TRANSPORT ? transport : List.of(),
        when);
  }

  /** The app's own question, when the answer fits it; else {@code null}, a question of its own. */
  private static Use use(
      String raw,
      String label,
      String type,
      List<String> options,
      List<Transport> transport,
      EventWords.Cohort cohort,
      Set<Use> taken) {
    Use use = null;
    for (Use value : Use.values()) {
      if (value.name().equals(text(raw))) {
        use = value;
      }
    }
    if (use == null || (taken.contains(use) && !use.merges())) {
      return null;
    }
    boolean written = type.equals("SHORT_TEXT") || type.equals("NUMBER");
    boolean fits =
        switch (use) {
          case NAME -> type.equals("SHORT_TEXT");
          case PHONE -> written || type.equals("PHONE");
          // 학년 picked from a list keeps its list; only a written answer becomes the app's own.
          case COHORT -> written || (!cohort.digits && type.equals("LONG_TEXT"));
          case GENDER -> options.size() == 2;
          case UNIT ->
              (type.equals("SINGLE_CHOICE") || type.equals("DROPDOWN"))
                  && label.length() <= FormSetup.WORD_MAX
                  && options.size() <= FormSetup.LIST_MAX
                  && options.stream().allMatch(name -> name.length() <= FormSetup.LIST_ITEM_MAX);
          // A second question about the same trip ("태울 수 있는 자리") names no way of its own.
          case TRANSPORT -> !transport.isEmpty() || taken.contains(Use.TRANSPORT);
          case ATTENDANCE, LODGING -> true;
          case CONSENT -> type.equals("CONSENT") || type.equals("YES_NO");
        };
    return fits ? use : null;
  }

  private static When when(
      FormImportModel.Question raw,
      Map<Integer, Question> earlier,
      UnaryOperator<String> contacts) {
    Question opener = raw.whenQuestion() == null ? null : earlier.get(raw.whenQuestion());
    if (opener == null || raw.whenAnswers() == null) {
      return null;
    }
    List<String> answers = new ArrayList<>();
    for (String value : raw.whenAnswers()) {
      String answer = line(value, contacts, FieldRules.OPTION_LABEL_MAX);
      if (opener.type().equals("YES_NO")) {
        answer = YES.contains(answer) ? YES_WORD : NO.contains(answer) ? NO_WORD : "";
      } else if (!opener.options().contains(answer)) {
        answer = "";
      }
      if (!answer.isEmpty() && !answers.contains(answer)) {
        answers.add(answer);
      }
    }
    int choices = opener.type().equals("YES_NO") ? 2 : opener.options().size();
    // Every answer leads here: no condition, and nothing was lost by dropping it.
    if (answers.isEmpty() || (answers.size() == choices && !opener.allowOther())) {
      return null;
    }
    return new When(opener.number(), List.copyOf(answers));
  }

  private static List<Transport> transport(List<String> raw) {
    Set<Transport> out = EnumSet.noneOf(Transport.class);
    for (String value : raw == null ? List.<String>of() : raw) {
      for (Transport way : Transport.values()) {
        if (way.name().equals(text(value))) {
          out.add(way);
        }
      }
    }
    return List.copyOf(out);
  }

  private static boolean yesOrNo(List<String> options) {
    return options.size() == 2
        && options.stream().anyMatch(YES::contains)
        && options.stream().anyMatch(NO::contains);
  }

  private static boolean isOther(String option) {
    String name = option.replaceAll("[\\s:.()…_]", "").toLowerCase(Locale.ROOT);
    return name.equals("기타") || name.equals("other");
  }

  private static String text(String raw) {
    return raw == null ? "" : raw.strip();
  }

  /** One line: a title or a choice copied from a page may break anywhere. */
  private static String line(String raw, UnaryOperator<String> contacts, int max) {
    return cut(contacts.apply(text(raw).replaceAll("\\s+", " ")), max);
  }

  private static String cut(String text, int max) {
    return text.length() <= max ? text : text.substring(0, max).strip();
  }
}
