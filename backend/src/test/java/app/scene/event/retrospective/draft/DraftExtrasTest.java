package app.scene.event.retrospective.draft;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.expense.ExpenseViews;
import app.scene.event.question.QuestionViews;
import app.scene.event.survey.SurveyResults;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** DEC-163: the wrap-up lines, and what never goes into them. */
class DraftExtrasTest {

  private static ExpenseViews.Item item(Integer amount, String category) {
    return new ExpenseViews.Item(
        UUID.randomUUID(),
        UUID.randomUUID(),
        LocalDate.of(2027, 1, 22),
        "비밀가게",
        amount,
        category,
        "비밀결제자",
        false,
        "비밀메모",
        false,
        false,
        1,
        Instant.EPOCH);
  }

  private static ExpenseViews.Board board(Integer budget, ExpenseViews.Item... items) {
    return new ExpenseViews.Board(
        new ExpenseViews.Settings(budget, List.of(), 1),
        List.of(items),
        new ExpenseViews.Fee(0, 0),
        List.of(),
        true);
  }

  @Test
  void surveyCountsGoAndTypedAnswersDoNot() {
    SurveyResults results =
        new SurveyResults(
            12,
            40,
            List.of(
                new SurveyResults.QuestionResult(
                    UUID.randomUUID(),
                    "식사는 어땠나요?",
                    "SINGLE_CHOICE",
                    12,
                    List.of(
                        new SurveyResults.OptionCount("a", "좋았어요", 9),
                        new SurveyResults.OptionCount("b", "아쉬웠어요", 3)),
                    null,
                    null,
                    List.of("비밀답")),
                new SurveyResults.QuestionResult(
                    UUID.randomUUID(), "또 올까요?", "YES_NO", 10, null, 8, 2, List.of()),
                new SurveyResults.QuestionResult(
                    UUID.randomUUID(), "하고 싶은 말", "TEXT", 5, null, null, null, List.of("비밀답"))));
    assertThat(DraftExtras.survey(results))
        .containsExactly("설문: 12명 응답", "- 식사는 어땠나요?: 좋았어요 9명, 아쉬웠어요 3명", "- 또 올까요?: 예 8명, 아니요 2명");
    assertThat(DraftExtras.survey(new SurveyResults(0, 40, results.questions()))).isEmpty();
  }

  @Test
  void spendingGoesByCategoryAgainstTheBudget() {
    assertThat(
            DraftExtras.expenses(
                board(1_000_000, item(300_000, "식비"), item(500_000, "식비"), item(50_000, null))))
        .containsExactly(
            "지출: 모두 850,000원, 예산 1,000,000원보다 150,000원 적음", "- 기타 50,000원", "- 식비 800,000원");
    assertThat(DraftExtras.expenses(board(100, item(150, "교통"), item(null, null))).getFirst())
        .isEqualTo("지출: 모두 150원, 예산 100원보다 50원 많음. 금액을 적지 않은 지출 1건은 뺀 수");
    assertThat(DraftExtras.expenses(board(null, item(150, "교통"))).getFirst())
        .isEqualTo("지출: 모두 150원");
    assertThat(DraftExtras.expenses(board(1_000_000))).isEmpty();
  }

  @Test
  void faqsGoAsQuestionsWithoutContacts() {
    assertThat(
            DraftExtras.faqs(
                List.of(
                    new QuestionViews.Faq(
                        UUID.randomUUID(), "주차 되나요? 010-1234-5678", "비밀답", Instant.EPOCH))))
        .containsExactly("자주 묻는 질문으로 올린 것: 1개", "- 주차 되나요?");
    assertThat(DraftExtras.faqs(List.of())).isEmpty();
  }
}
