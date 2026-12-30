package app.scene.event.form.importer;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.form.importer.ImportedForm.Question;
import app.scene.event.form.importer.ImportedForm.Transport;
import app.scene.event.form.importer.ImportedForm.Use;
import app.scene.event.form.importer.ImportedForm.When;
import app.scene.event.lifecycle.EventWords.Cohort;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** The code's check of a form the model read (DEC-175). */
class ImportedFormTest {

  /** One question as the model writes it, changed only where a case needs it. */
  static final class Read {
    final int number;
    final String label;
    String type = "SHORT_TEXT";
    List<String> options = List.of();
    boolean allowOther;
    String use = "";
    List<String> transport = List.of();
    int whenQuestion;
    List<String> whenAnswers = List.of();

    Read(int number, String label) {
      this.number = number;
      this.label = label;
    }

    Read type(String value, String... choices) {
      type = value;
      options = List.of(choices);
      return this;
    }

    Read use(String value) {
      use = value;
      return this;
    }

    Read ways(String... values) {
      transport = List.of(values);
      return this;
    }

    Read when(int question, String... answers) {
      whenQuestion = question;
      whenAnswers = List.of(answers);
      return this;
    }

    FormImportModel.Question question() {
      return new FormImportModel.Question(
          number,
          label,
          "",
          type,
          true,
          options,
          allowOther,
          use,
          transport,
          whenQuestion,
          whenAnswers);
    }
  }

  static Read q(int number, String label) {
    return new Read(number, label);
  }

  static List<Question> check(Cohort cohort, Read... read) {
    List<FormImportModel.Question> questions = List.of(read).stream().map(Read::question).toList();
    return ImportedForm.check(
            new FormImportModel.Reply("", questions, 1, 1), cohort, value -> value)
        .questions();
  }

  static List<Question> check(Read... read) {
    return check(Cohort.COHORT, read);
  }

  static Question only(Read read) {
    return check(read).getFirst();
  }

  @Test
  void choicesAreCleanedAndAChoiceWithoutThemBecomesAWrittenAnswer() {
    Question sizes = only(q(1, " 티셔츠\n 사이즈 ").type("SINGLE_CHOICE", "S", " M ", "S", "", "기타:"));
    assertThat(sizes.label()).isEqualTo("티셔츠 사이즈");
    assertThat(sizes.options()).containsExactly("S", "M");
    assertThat(sizes.allowOther()).isTrue();

    Question list = only(q(1, "직분").type("DROPDOWN", "집사", "기타"));
    assertThat(list.options()).containsExactly("집사", "기타");
    assertThat(list.allowOther()).isFalse();

    assertThat(only(q(1, "특강").type("MULTI_CHOICE")).type()).isEqualTo("SHORT_TEXT");
    assertThat(only(q(1, "사진").type("FILE")).type()).isEqualTo("SHORT_TEXT");
    assertThat(only(q(1, "처음 오셨나요?").type("SINGLE_CHOICE", "네", "아니오")))
        .satisfies(
            yes -> {
              assertThat(yes.type()).isEqualTo("YES_NO");
              assertThat(yes.options()).isEmpty();
            });
    assertThat(check(q(1, "  "), q(2, "이름"))).extracting(Question::number).containsExactly(1);
  }

  @Test
  void aConditionHoldsOnlyOnAnEarlierQuestionAndItsOwnAnswers() {
    List<Question> form =
        check(
            q(10, "처음 오셨나요?").type("SINGLE_CHOICE", "예", "아니요"),
            q(11, "누구 소개로 오셨나요?").when(10, "예"),
            q(12, "직분").type("SINGLE_CHOICE", "학생", "교사", "간사"),
            q(13, "맡은 반").when(12, "교사", "간사", "없는 답"),
            q(14, "학교").when(15, "학생"),
            q(15, "학년").when(12, "없는 답"),
            q(16, "한마디").when(12, "학생", "교사", "간사"));
    assertThat(form.get(1).when()).isEqualTo(new When(1, List.of("예")));
    assertThat(form.get(1).required()).isTrue();
    assertThat(form.get(3).when()).isEqualTo(new When(3, List.of("교사", "간사")));
    // Pointing forward or at no answer: asked of everyone, so no longer required.
    assertThat(form.subList(4, 6)).allMatch(item -> item.when() == null && !item.required());
    assertThat(form.get(6).when()).isNull();
  }

  @Test
  void theAppsOwnQuestionIsUsedOnceAndOnlyWhenTheAnswerFits() {
    List<Question> form =
        check(
            q(1, "이름").use("NAME"),
            q(2, "추천인 이름").use("NAME"),
            q(3, "연락처").type("PHONE").use("PHONE"),
            q(4, "성별").type("SINGLE_CHOICE", "형제", "자매").use("GENDER"),
            q(5, "셀").type("DROPDOWN", "1셀", "2셀").use("UNIT"),
            q(6, "부서").type("DROPDOWN", "청년부", "장년부").use("UNIT"),
            q(7, "참석").type("SINGLE_CHOICE", "전체", "부분").use("ATTENDANCE"),
            q(8, "언제 오시나요?").use("ATTENDANCE"),
            q(9, "이름표 색").use("없는 말"),
            q(10, "주민등록번호 앞자리").type("LONG_TEXT").use("COHORT"));
    assertThat(form)
        .extracting(Question::use)
        .containsExactly(
            Use.NAME,
            null,
            Use.PHONE,
            Use.GENDER,
            Use.UNIT,
            null,
            Use.ATTENDANCE,
            Use.ATTENDANCE,
            null,
            null);
    // A list keeps its list; a 소속 without one, or called by a sentence, is a question of its own.
    assertThat(only(q(1, "또래").type("DROPDOWN", "93", "94").use("COHORT")).use()).isNull();
    assertThat(check(Cohort.GRADE, q(1, "학년").use("COHORT")).getFirst().use())
        .isEqualTo(Use.COHORT);
    assertThat(only(q(1, "셀").use("UNIT")).use()).isNull();
    assertThat(only(q(1, "어".repeat(21)).type("DROPDOWN", "1셀").use("UNIT")).use()).isNull();
  }

  @Test
  void transportNeedsAWayTheAppKnows() {
    List<Question> form =
        check(
            q(1, "태울 수 있는 자리").use("TRANSPORT"),
            q(2, "오는 방법")
                .type("SINGLE_CHOICE", "교회 버스", "자차", "기차")
                .use("TRANSPORT")
                .ways("PUBLIC_TRANSIT", "GROUP_BUS", "CAR", "BIKE"),
            q(3, "태울 수 있는 자리").type("NUMBER").use("TRANSPORT"));
    assertThat(form).extracting(Question::use).containsExactly(null, Use.TRANSPORT, Use.TRANSPORT);
    assertThat(form.get(1).transport())
        .containsExactly(Transport.GROUP_BUS, Transport.CAR, Transport.PUBLIC_TRANSIT);
  }

  @Test
  void everythingIsCutToWhatAFormHolds() {
    Read[] many = IntStream.rangeClosed(1, 70).mapToObj(i -> q(i, "질문 " + i)).toArray(Read[]::new);
    assertThat(check(many)).hasSize(ImportedForm.QUESTIONS_MAX);

    List<String> options = IntStream.range(0, 60).mapToObj(i -> "보기 " + i).toList();
    assertThat(only(q(1, "고르기").type("SINGLE_CHOICE", options.toArray(String[]::new))).options())
        .hasSize(50);
    assertThat(only(q(1, "가".repeat(300))).label()).hasSize(200);

    ImportedForm empty =
        ImportedForm.check(
            new FormImportModel.Reply("안".repeat(1200), null, 1, 1), Cohort.COHORT, v -> v);
    assertThat(empty.notice()).hasSize(1000);
    assertThat(empty.questions()).isEmpty();

    FormImportModel.Question blank =
        new FormImportModel.Question(
            null, "빈칸", null, null, null, null, null, null, null, null, null);
    List<FormImportModel.Question> nulls = new ArrayList<>(Collections.nCopies(2, blank));
    assertThat(
            ImportedForm.check(new FormImportModel.Reply(null, nulls, 1, 1), Cohort.COHORT, v -> v)
                .questions())
        .allMatch(item -> item.type().equals("SHORT_TEXT") && !item.required());
  }
}
