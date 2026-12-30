package app.scene.event.sharecard;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The days in words, the same as the apply page ({@code eventPeriod.ts}), and the page's escaping.
 */
class SharePeriodTest {

  @Test
  void writesTheDaysAsTheApplyPageDoes() {
    assertThat(SharePeriod.text(EventDays.none())).isNull();
    assertThat(range("2027-02-28", "2027-02-28")).isEqualTo("2월 28일 (일)");
    assertThat(range("2027-02-25", "2027-02-27")).isEqualTo("2월 25일 (목) – 27일 (토)");
    assertThat(range("2027-02-28", "2027-03-02")).isEqualTo("2월 28일 (일) – 3월 2일 (화)");
    assertThat(range("2026-12-31", "2027-01-01")).isEqualTo("12월 31일 (목) – 1월 1일 (금)");
    assertThat(
            SharePeriod.text(
                EventDays.of(List.of(day("2027-01-09"), day("2027-01-10"), day("2027-01-17")))))
        .isEqualTo("1월 9일 (토) – 10일 (일), 17일 (일)");
    assertThat(SharePeriod.text(EventDays.of(List.of(day("2027-01-30"), day("2027-02-06")))))
        .isEqualTo("1월 30일 (토), 2월 6일 (토)");
  }

  @Test
  void anEventNameCannotAddMarkup() {
    String html =
        LinkPreviewPage.html(
            new ShareCard("\"><script>alert(1)</script>", null, null, false), "https://s.example");
    assertThat(html).doesNotContain("<script>").contains("&lt;script&gt;");
    assertThat(html).doesNotContain("og:description");
    assertThat(html).contains("content=\"https://s.example/icons/share-1.jpg\"");
    UUID id = UUID.randomUUID();
    assertThat(LinkPreviewPage.html(new ShareCard("행사", "내일", id, false), "https://s.example"))
        .contains("content=\"https://s.example/api/v1/public/posters/" + id + "/card.jpg\"")
        .contains("<meta property=\"og:title\" content=\"행사\" />")
        .contains("<meta property=\"og:description\" content=\"내일\" />");
  }

  private static String range(String start, String end) {
    return SharePeriod.text(EventDays.range(day(start), day(end)));
  }

  private static LocalDate day(String text) {
    return LocalDate.parse(text);
  }
}
