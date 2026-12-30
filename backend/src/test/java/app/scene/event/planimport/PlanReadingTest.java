package app.scene.event.planimport;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.EventType;
import app.scene.event.form.importer.FormImportModel;
import app.scene.event.form.importer.ImportedForm;
import app.scene.event.planimport.EventPlanModel.Info;
import app.scene.event.planimport.EventPlanModel.Row;
import app.scene.event.planimport.EventPlanModel.Todo;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/** The code's check of a plan the model read (DEC-191). */
class PlanReadingTest {

  private static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

  private final PlanReading reading = new PlanReading(4, TODAY);

  private static Info info(String start, String end, int days) {
    return new Info(
        " 2026 전교인  여름캠프 ", "CAMP", start, end, days, "푸른솔수양관", "", "전교인 120명", 9_600_000L, "");
  }

  private static Todo todo(String due, Integer before) {
    return new Todo("버스 예약", "", due, before, 3);
  }

  private Integer before(String due, Integer before) {
    return reading.task(todo(due, before)).orElseThrow().daysBefore();
  }

  private static EventPlanModel.Question question(String label, String type, String use) {
    return new EventPlanModel.Question(
        new FormImportModel.Question(
            1, label, "", type, true, List.of(), false, use, List.of(), 0, List.of()),
        4);
  }

  @Test
  void theEventComesWithItsDaysCounted() {
    assertThat(reading.info(info("2026-08-06", "2026-08-08", 0)))
        .isEqualTo(
            new PlanReading.Info(
                "2026 전교인 여름캠프",
                EventType.CAMP,
                LocalDate.of(2026, 8, 6),
                3,
                "푸른솔수양관",
                "",
                "전교인 120명",
                9_600_000L));
  }

  @Test
  void whatThePlanDoesNotSayStaysEmpty() {
    PlanReading.Info read =
        reading.info(new Info(null, "수련회", "여름", null, 3, null, null, null, 0L, null));
    assertThat(read.name()).isEmpty();
    assertThat(read.eventType()).isEqualTo(EventType.OTHER);
    assertThat(read.startDate()).isNull();
    assertThat(read.days()).isEqualTo(3);
    assertThat(read.budgetWon()).isNull();
    assertThat(reading.info(info("2026-08-06", "2026-08-01", -2)).days()).isZero();
  }

  @Test
  void aDateWithoutAYearIsItsNextOne() {
    assertThat(reading.info(info("0000-08-06", "0000-08-08", 0)).startDate())
        .isEqualTo(LocalDate.of(2027, 8, 6));
    assertThat(before("0000-07-07", null)).isEqualTo(30);

    PlanReading.Info winter = reading.info(info("0000-01-22", "0000-01-24", 0));
    assertThat(winter.startDate()).isEqualTo(LocalDate.of(2027, 1, 22));
    assertThat(winter.days()).isEqualTo(3);
    // The autumn before it, not the one after.
    assertThat(before("0000-11-23", null)).isEqualTo(60);
  }

  @Test
  void aTaskKeepsHowFarFromTheEventItWas() {
    reading.info(info("2026-08-06", "2026-08-08", 0));
    assertThat(before("2026-05-07", null)).isEqualTo(91);
    assertThat(before("2026-08-15", null)).isEqualTo(-9);
    assertThat(before("", 14)).isEqualTo(14);
    assertThat(before("", null)).isNull();
    assertThat(before("5월쯤", null)).isNull();
    assertThat(before("2020-05-07", null)).isNull();
    assertThat(before("", 5000)).isNull();
  }

  @Test
  void aTaskDateMeansNothingWithoutTheEventsOwn() {
    reading.info(info("", "", 3));
    assertThat(before("2026-05-07", null)).isNull();
    assertThat(before("", 30)).isEqualTo(30);
  }

  @Test
  void rowsAreReadAsATimetableAndATimeIsNeverGuessed() {
    PlanReading.Row row =
        reading
            .row(new Row(2, "오후 2시", "15:30", "특강", "본당", "강사 [이름1] 목사", "PROGRAM", 2))
            .orElseThrow();
    assertThat(row)
        .isEqualTo(
            new PlanReading.Row(2, "14:00", "15:30", "특강", "본당", "강사 [이름1] 목사", "PROGRAM", 2));

    PlanReading.Row night =
        reading.row(new Row(null, "23:00", "07:00", "취침", "", "", "잠", 9)).orElseThrow();
    assertThat(night)
        .isEqualTo(new PlanReading.Row(2, "23:00", null, "취침", null, null, "OTHER", null));

    PlanReading.Row open =
        reading.row(new Row(3, "점심 뒤", "16:00", "자유 시간", null, null, null, 0)).orElseThrow();
    assertThat(open.startTime()).isNull();
    assertThat(open.endTime()).isNull();
    assertThat(reading.row(new Row(3, "09:00", "", " ", "", "", "", 1))).isEmpty();
  }

  @Test
  void aContactLeftUncoveredIsTakenOutAndNamesStayLabels() {
    assertThat(
            reading
                .row(new Row(1, "09:00", "", "답사 010-1234-5678", "", "[이름12] [연락처3]", "", 1))
                .orElseThrow())
        .satisfies(
            row -> {
              assertThat(row.title()).isEqualTo("답사");
              assertThat(row.note()).isEqualTo("[이름12] [연락처3]");
            });
  }

  @Test
  void aLongTextIsNeverCutThroughALabel() {
    String title = "가".repeat(97) + "[이름12] 목사";
    assertThat(reading.task(new Todo(title, "", "", null, 1)).orElseThrow().title())
        .isEqualTo("가".repeat(97));
  }

  @Test
  void theListsEnd() {
    long rows =
        IntStream.range(0, 130)
            .filter(i -> reading.row(new Row(1, "09:00", "", "일정" + i, "", "", "", 1)).isPresent())
            .count();
    long tasks = IntStream.range(0, 90).filter(i -> reading.task(todo("", 1)).isPresent()).count();
    assertThat(rows).isEqualTo(100);
    assertThat(tasks).isEqualTo(60);
  }

  @Test
  void theFormIsCheckedAsAnImportedOneIs() {
    reading.info(new Info("", "", "", "", 0, "", "", "", 0L, "회비는 6만 원이에요. 문의 010-1111-2222"));
    reading.question(question("참가자 이름", "SHORT_TEXT", "NAME"));
    reading.question(question("학년", "SHORT_TEXT", "COHORT"));
    reading.question(question("방 번호", "SINGLE_CHOICE", "ROOM"));

    PlanReading.Form form = reading.form().orElseThrow();

    assertThat(form.notice()).isEqualTo("회비는 6만 원이에요. 문의");
    assertThat(form.page()).isEqualTo(4);
    assertThat(form.questions())
        .extracting(ImportedForm.Question::use)
        .containsExactly(ImportedForm.Use.NAME, ImportedForm.Use.COHORT, null);
    assertThat(form.questions().getLast().type()).isEqualTo("SHORT_TEXT");
  }

  @Test
  void aPlanWithoutAFormGivesNone() {
    reading.info(info("2026-08-06", "2026-08-08", 0));
    assertThat(reading.form()).isEmpty();
  }
}
