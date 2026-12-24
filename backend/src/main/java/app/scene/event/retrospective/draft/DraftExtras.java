package app.scene.event.retrospective.draft;

import app.scene.event.aicontext.EventContext;
import app.scene.event.expense.ExpenseService;
import app.scene.event.expense.ExpenseViews;
import app.scene.event.notice.polish.ContactMask;
import app.scene.event.question.QuestionService;
import app.scene.event.question.QuestionViews;
import app.scene.event.survey.SurveyResults;
import app.scene.event.survey.SurveyService;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * What the wrap-up screens add to the retrospective material (DEC-163): the survey's choice counts,
 * what was spent by category against the budget, and the 자주 묻는 질문. Each is the read the asker's own
 * screen makes, so without {@code FINANCE_READ} no amount goes, and one with nothing in it is left
 * out. Never what a participant typed (survey texts, questions), a store, a payer or a memo.
 */
@Component
public class DraftExtras {

  static final int QUESTIONS_MAX = 10;
  static final int OPTIONS_MAX = 6;
  static final int FAQS_MAX = 5;
  static final int CATEGORIES_MAX = 10;
  static final int LABEL_MAX = 60;

  private final SurveyService surveys;
  private final ExpenseService expenses;
  private final QuestionService questions;

  public DraftExtras(SurveyService surveys, ExpenseService expenses, QuestionService questions) {
    this.surveys = surveys;
    this.expenses = expenses;
    this.questions = questions;
  }

  /** Lines to follow the material, empty when there is none. Call it outside a transaction. */
  public String read(UUID actorId, UUID eventId) {
    List<String> lines = new ArrayList<>();
    SurveyResults survey = EventContext.ifAllowed(() -> surveys.results(actorId, eventId));
    if (survey != null) {
      lines.addAll(survey(survey));
    }
    ExpenseViews.Board board = EventContext.ifAllowed(() -> expenses.board(actorId, eventId));
    if (board != null) {
      lines.addAll(expenses(board));
    }
    QuestionViews.Board asked = EventContext.ifAllowed(() -> questions.board(actorId, eventId));
    if (asked != null) {
      lines.addAll(faqs(asked.faqs()));
    }
    return String.join("\n", lines);
  }

  static List<String> survey(SurveyResults results) {
    if (results.responseCount() == 0) {
      return List.of();
    }
    List<String> lines = new ArrayList<>();
    lines.add("설문: " + results.responseCount() + "명 응답");
    for (SurveyResults.QuestionResult question : results.questions()) {
      if (lines.size() > QUESTIONS_MAX) {
        break;
      }
      List<String> counts = new ArrayList<>();
      if (question.options() != null) {
        question.options().stream()
            .filter(option -> option.count() > 0)
            .sorted(Comparator.comparingLong(SurveyResults.OptionCount::count).reversed())
            .limit(OPTIONS_MAX)
            .forEach(option -> counts.add(clean(option.label()) + " " + option.count() + "명"));
      } else if (question.yes() != null) {
        counts.add("예 " + question.yes() + "명");
        counts.add("아니요 " + question.no() + "명");
      }
      if (question.answered() > 0 && !counts.isEmpty()) {
        lines.add("- " + clean(question.label()) + ": " + String.join(", ", counts));
      }
    }
    return lines;
  }

  static List<String> expenses(ExpenseViews.Board board) {
    Map<String, Long> byCategory = new TreeMap<>();
    long spent = 0;
    int unread = 0;
    for (ExpenseViews.Item item : board.items()) {
      if (item.amount() == null) {
        unread++;
        continue;
      }
      spent += item.amount();
      String category = item.category() == null ? "기타" : item.category();
      byCategory.merge(category, (long) item.amount(), Long::sum);
    }
    if (byCategory.isEmpty()) {
      return List.of();
    }
    StringBuilder line = new StringBuilder("지출: 모두 ").append(won(spent));
    Integer budget = board.settings().budget();
    if (budget != null && budget > 0) {
      long left = budget - spent;
      line.append(", 예산 ").append(won(budget));
      line.append(
          left == 0 ? "과 같음" : left > 0 ? "보다 " + won(left) + " 적음" : "보다 " + won(-left) + " 많음");
    }
    if (unread > 0) {
      line.append(". 금액을 적지 않은 지출 ").append(unread).append("건은 뺀 수");
    }
    List<String> lines = new ArrayList<>();
    lines.add(line.toString());
    byCategory.entrySet().stream()
        .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
        .limit(CATEGORIES_MAX)
        .forEach(entry -> lines.add("- " + clean(entry.getKey()) + " " + won(entry.getValue())));
    return lines;
  }

  static List<String> faqs(List<QuestionViews.Faq> faqs) {
    if (faqs.isEmpty()) {
      return List.of();
    }
    List<String> lines = new ArrayList<>();
    lines.add("자주 묻는 질문으로 올린 것: " + faqs.size() + "개");
    faqs.stream().limit(FAQS_MAX).forEach(faq -> lines.add("- " + clean(faq.question())));
    return lines;
  }

  /** One line without contacts, at most {@link #LABEL_MAX} characters. */
  static String clean(String text) {
    String line = ContactMask.strip(text == null ? "" : text.replaceAll("\\s+", " "));
    if (line.codePointCount(0, line.length()) <= LABEL_MAX) {
      return line;
    }
    return line.substring(0, line.offsetByCodePoints(0, LABEL_MAX)) + "…";
  }

  private static String won(long amount) {
    return String.format("%,d원", amount);
  }
}
