package app.scene.event.retrospective.draft;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventDays;
import app.scene.event.lifecycle.EventWords;
import app.scene.event.lifecycle.EventZone;
import app.scene.event.overview.EventOverview;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** The material text (DEC-101 §2–4), without a database. */
class DraftMaterialsTest {

  private final JsonMapper json = JsonMapper.builder().build();

  private static DraftCounts counts(int submitted, int checkedIn, int notices) {
    return new DraftCounts(submitted, 0, checkedIn, 0, 0, 0, 0, notices, 3, 2, 0, 1, 0, 2, 1);
  }

  private static String snapshot(String item, String start, String category) {
    return """
        {"items":[{"itemId":"%s","day":2,"startTime":"%s:00","title":"김집사 특강",
          "place":"본관","description":"문의 010-1234-5678","category":"%s"}]}
        """
        .formatted(item, start, category);
  }

  @Test
  void fixedSentencesFromCountsAndNoTitlesOfScheduleItems() {
    String item = "11111111-1111-1111-1111-111111111111";
    List<DraftPublicationRow> publications =
        List.of(
            new DraftPublicationRow(
                Instant.parse("2026-12-20T03:00:00Z"), snapshot(item, "10:00", "WORSHIP"), "{}"),
            new DraftPublicationRow(
                Instant.parse("2026-12-27T04:05:00Z"),
                snapshot(item, "11:00", "WORSHIP"),
                """
                {"added":[],"changed":[{"itemId":"%s","title":"김집사 특강",
                  "fields":["startTime","place","slotId"]}],
                 "removed":[{"itemId":"gone","title":"이전 항목"}]}
                """
                    .formatted(item)));
    DraftMaterials.Facts facts =
        new DraftMaterials.Facts(
            "겨울 수련회",
            "RETREAT",
            LocalDate.parse("2026-12-26"),
            LocalDate.parse("2026-12-28"),
            counts(40, 37, 1),
            false,
            publications,
            List.of(
                new DraftNoticeRow(
                    "출발 안내 — 문의 010-2222-3333, a@b.kr", Instant.parse("2026-12-29T00:00:00Z"))),
            EventZone.DEFAULT);

    String text = DraftMaterials.render(facts, json);

    assertThat(text)
        .isEqualTo(
            """
            행사 이름: 겨울 수련회
            종류: 수련회
            기간: 2026-12-26 ~ 2026-12-28 (3일)
            신청: 40명
            도착 체크인: 37명 (신청한 사람의 93%)
            조 편성: 없음
            일정: 처음 공개 행사 6일 전 12:00, 그 뒤 다시 공개 1번
            - 2일차 13:05: 변경 1건(2일차 11:00 집회의 시작 시각·장소) / 취소 1건(항목)
            공지: 발행 1개
            - 행사 끝나고 1일 뒤 09:00 "출발 안내 — 문의 [연락처1], [연락처2]"
            할 일: 3개 중 완료 2개, 진행 중 0개, 할 일 1개, 취소 0개. 마감일이 있는 2개 중 마감을 넘긴 것 1개""");
    assertThat(text).doesNotContain("김집사").doesNotContain("본관").doesNotContain("010-");
  }

  @Test
  void emptyEventAndCapsOnLongLists() {
    List<DraftPublicationRow> many = new ArrayList<>();
    for (int i = 0; i < 25; i++) {
      many.add(
          new DraftPublicationRow(
              Instant.parse("2026-12-26T00:00:00Z").plusSeconds(60L * i),
              "{\"items\":[]}",
              "{\"added\":[],\"changed\":[],\"removed\":[]}"));
    }
    List<DraftNoticeRow> notices = new ArrayList<>();
    for (int i = 0; i < DraftMaterials.NOTICES_MAX; i++) {
      notices.add(new DraftNoticeRow("가".repeat(80), Instant.parse("2026-12-26T00:00:00Z")));
    }
    DraftMaterials.Facts facts =
        new DraftMaterials.Facts(
            "행사",
            null,
            null,
            null,
            new DraftCounts(0, 0, 0, 0, 0, 0, 0, 35, 0, 0, 0, 0, 0, 0, 0),
            false,
            many,
            notices,
            EventZone.DEFAULT);

    String text = DraftMaterials.render(facts, json);

    assertThat(text)
        .contains("종류: 정하지 않음")
        .contains("기간: 정하지 않음")
        .contains("도착 체크인: 기록 없음\n")
        .contains("다시 공개 24번")
        .contains("- (앞의 4번은 줄임)")
        .contains("바뀐 항목 없음")
        .contains("- 외 5개")
        .contains("가".repeat(60) + "…\"")
        .contains("할 일: 없음");
    assertThat(text.lines().filter(l -> l.contains("바뀐 항목 없음")).count()).isEqualTo(20);
  }

  @Test
  void saysTheEventsOwnWords() {
    String item = "11111111-1111-1111-1111-111111111111";
    DraftMaterials.Facts facts =
        new DraftMaterials.Facts(
            "여름 성경학교",
            "BIBLE_SCHOOL",
            LocalDate.parse("2026-12-26"),
            LocalDate.parse("2026-12-27"),
            new DraftCounts(10, 0, 8, 2, 10, 2, 1, 0, 1, 0, 0, 1, 0, 1, 1),
            false,
            List.of(
                new DraftPublicationRow(
                    Instant.parse("2026-12-20T03:00:00Z"),
                    snapshot(item, "10:00", "WORSHIP"),
                    "{}"),
                new DraftPublicationRow(
                    Instant.parse("2026-12-21T03:00:00Z"),
                    snapshot(item, "11:00", "WORSHIP"),
                    """
                    {"added":[],"changed":[{"itemId":"%s","fields":["startTime"]}],"removed":[]}
                    """
                        .formatted(item))),
            List.of(),
            EventZone.DEFAULT,
            EventDays.range(LocalDate.parse("2026-12-26"), LocalDate.parse("2026-12-27")),
            EventWords.of("AGE", "WORSHIP", "CLASS"),
            new EventOverview("복음 전하기 010-2222-3333", "초등학생", null),
            List.of("간식 주문 010-2222-3333"));

    assertThat(DraftMaterials.render(facts, json))
        .contains("목적: 복음 전하기 [연락처1]\n대상: 초등학생\n")
        .contains("반 편성: 반 2개")
        .contains("교사 2명")
        .contains("- 마감을 넘긴 일: 간식 주문 [연락처1]")
        .contains("11:00 예배의 시작 시각")
        .doesNotContain("조장")
        .doesNotContain("집회");
  }
}
