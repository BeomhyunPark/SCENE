package app.scene.event.schedule.paste;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The code's check (DEC-104 §3) on rows a model might write for real Korean timetables: mixed time
 * and day notations are read, and a day outside the period, an end not after the start, or an
 * unreadable value is a problem on the row. Period: 2027-02-26 (금) ~ 2027-02-28 (일), 3 days.
 */
class PasteRowsTest {

  static final LocalDate START = LocalDate.of(2027, 2, 26);
  static final int DAYS = 3;

  static PasteRows.Draft row(String day, String start, String end, String title) {
    return PasteRows.check(new PasteModel.Row(day, start, end, title, "", "PROGRAM"), START, DAYS);
  }

  @Test
  void hangulDocumentWithDayHeadingsAndColonTimes() {
    // 한글 문서: "1일차 (2/26 금)" 아래 "14:00~15:00 등록 및 개회예배 / 본당".
    PasteRows.Draft a = row("1일차", "14:00", "15:00", "등록 및 개회예배");
    PasteRows.Draft b = row("1", "9:30", "", "아침 산책");
    assertThat(a.day()).isEqualTo(1);
    assertThat(a.startTime()).isEqualTo("14:00");
    assertThat(a.endTime()).isEqualTo("15:00");
    assertThat(a.problems()).isEmpty();
    assertThat(b.startTime()).isEqualTo("09:30");
    assertThat(b.endTime()).isNull();
    assertThat(b.problems()).isEmpty();
  }

  @Test
  void kakaoMessageWithHangulTimesAndWeekdays() {
    // 카톡: "토) 오전 7시반 기상", "토 오후 2시~5시 레크", "주일 낮 12시 점심".
    PasteRows.Draft wake = row("토", "오전 7시반", "", "기상");
    PasteRows.Draft rec = row("토요일", "오후 2시", "오후 5시", "레크리에이션");
    PasteRows.Draft lunch = row("(일)", "낮 12시", "낮 1시", "점심");
    PasteRows.Draft night = row("2일째 날", "밤 10시 30분", "", "조별 나눔");
    assertThat(wake.day()).isEqualTo(2);
    assertThat(wake.startTime()).isEqualTo("07:30");
    assertThat(rec.startTime()).isEqualTo("14:00");
    assertThat(rec.endTime()).isEqualTo("17:00");
    assertThat(lunch.day()).isEqualTo(3);
    assertThat(lunch.startTime()).isEqualTo("12:00");
    assertThat(lunch.endTime()).isEqualTo("13:00");
    assertThat(night.day()).isEqualTo(2);
    assertThat(night.startTime()).isEqualTo("22:30");
    assertThat(List.of(wake, rec, lunch, night)).allMatch(r -> r.problems().isEmpty());
  }

  @Test
  void excelSheetWithDatesAndDotTimes() {
    // 엑셀: 날짜 칸 "2027-02-27", "2월 28일", "2/26(금)", 시각 칸 "19.30".
    assertThat(row("2027-02-27", "19.30", "21.00", "저녁 집회").day()).isEqualTo(2);
    assertThat(row("2027-02-27", "19.30", "21.00", "저녁 집회").startTime()).isEqualTo("19:30");
    assertThat(row("2월 28일", "08:00", "", "아침").day()).isEqualTo(3);
    assertThat(row("2/26(금)", "18:00", "", "저녁").day()).isEqualTo(1);
    assertThat(row("Day 3", "10:00", "", "파송 예배").day()).isEqualTo(3);
    assertThat(row("첫째 날", "13:00", "", "출발").day()).isEqualTo(1);
  }

  @Test
  void outsideThePeriodIsAProblemNotAGuess() {
    PasteRows.Draft fourth = row("4일차", "09:00", "", "해산");
    PasteRows.Draft before = row("2/25", "09:00", "", "사전 모임");
    PasteRows.Draft wednesday = row("수요일", "09:00", "", "준비 모임");
    assertThat(fourth.problems()).containsExactly("DAY_OUT_OF_PERIOD");
    assertThat(fourth.day()).isNull();
    assertThat(fourth.original().day()).isEqualTo("4일차");
    assertThat(before.problems()).containsExactly("DAY_OUT_OF_PERIOD");
    // No Wednesday in a Friday–Sunday period: it cannot be read.
    assertThat(wednesday.problems()).containsExactly("DAY_UNKNOWN");
    assertThat(row("", "09:00", "", "제목").problems()).containsExactly("DAY_UNKNOWN");
  }

  @Test
  void badTimesAndEndsBeforeStartsAreProblems() {
    assertThat(row("1", "25:00", "", "x").problems()).containsExactly("START_UNKNOWN");
    assertThat(row("1", "24:00", "", "x").problems()).containsExactly("START_UNKNOWN");
    assertThat(row("1", "오후 13시", "", "x").problems()).containsExactly("START_UNKNOWN");
    assertThat(row("1", "점심 후", "", "x").problems()).containsExactly("START_UNKNOWN");
    assertThat(row("1", "", "", "x").problems()).containsExactly("START_UNKNOWN");
    assertThat(row("1", "10:00", "9:00", "x").problems()).containsExactly("END_NOT_AFTER_START");
    assertThat(row("1", "10:00", "10:00", "x").problems()).containsExactly("END_NOT_AFTER_START");
    // An overnight end is not guessed here; the item editor makes overnight items.
    assertThat(row("1", "22:00", "00:30", "x").problems()).containsExactly("END_NOT_AFTER_START");
    assertThat(row("1", "10:00", "끝날 때까지", "x").problems()).containsExactly("END_UNKNOWN");
  }

  @Test
  void titlePlaceAndCategory() {
    assertThat(row("1", "10:00", "", "  ").problems()).containsExactly("TITLE_REQUIRED");
    assertThat(row("1", "10:00", "", "가".repeat(101)).problems()).containsExactly("TITLE_TOO_LONG");
    PasteRows.Draft odd =
        PasteRows.check(
            new PasteModel.Row("1", "10:00", "", "특강", " 본당 2층 ", "lecture"), START, DAYS);
    assertThat(odd.category()).isEqualTo("OTHER");
    assertThat(odd.place()).isEqualTo("본당 2층");
    PasteRows.Draft meal =
        PasteRows.check(new PasteModel.Row("1", "12:00", "", "점심", "", "meal"), START, DAYS);
    assertThat(meal.category()).isEqualTo("MEAL");
    assertThat(meal.place()).isNull();
  }

  @Test
  void aPeriodAcrossNewYearReadsJanuaryAsTheNextYear() {
    LocalDate start = LocalDate.of(2026, 12, 31);
    assertThat(PasteRows.day("1/1", start, 3)).isEqualTo(2);
    assertThat(PasteRows.day("12월 31일", start, 3)).isEqualTo(1);
  }
}
