package app.scene.event.design.ai;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.lifecycle.EventDays;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The words of a design: what the app lays, what goes to the picture model, what comes back. */
class DesignWordsTest {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static LocalDate day(int month, int day) {
    return LocalDate.of(2027, month, day);
  }

  @Test
  void datesReadAsOnAPoster() {
    EventDays days = EventDays.range(day(2, 25), day(2, 27));
    assertThat(DesignFacts.dates(days)).isEqualTo("2.25 – 27");
    assertThat(DesignFacts.weekdays(days)).isEqualTo("목 – 토");
    assertThat(DesignFacts.dates(EventDays.range(day(1, 30), day(2, 2)))).isEqualTo("1.30 – 2.2");
    assertThat(DesignFacts.dates(EventDays.range(day(5, 5), null))).isEqualTo("5.5");
    assertThat(DesignFacts.weekdays(EventDays.range(day(5, 5), null))).isEqualTo("수");
    assertThat(DesignFacts.dates(EventDays.none())).isEmpty();
    assertThat(DesignFacts.weekdays(EventDays.none())).isEmpty();
  }

  @Test
  void aPlaceTheNameAlreadySaysIsNotWrittenAgain() {
    assertThat(DesignFacts.place("2027 청년2부 캄보디아 비전트립", " 캄보디아 ")).isEmpty();
    assertThat(DesignFacts.place("2027 푸른숲 수련회", "푸른 숲")).isEmpty();
    assertThat(DesignFacts.place("2027 겨울수련회", " 가평 푸른숲수련원 ")).isEqualTo("가평 푸른숲수련원");
    assertThat(DesignFacts.place("2027 겨울수련회", null)).isEmpty();
  }

  @Test
  void aChurchTheNameOrThePlaceAlreadySaysIsNotWrittenAgain() {
    assertThat(DesignFacts.church("2027 찬양집회" + "한빛교회 본당", "한빛교회")).isEmpty();
    assertThat(DesignFacts.church("2027 한빛 교회 여름행사", "한빛교회")).isEmpty();
    assertThat(DesignFacts.church("2027 여름행사" + "가평 푸른숲수련원", " 한빛교회 ")).isEqualTo("한빛교회");
    assertThat(DesignFacts.church("2027 여름행사", null)).isEmpty();
  }

  @Test
  void aStreetAddressBeforeTheVenueIsShortenedToItsTown() {
    String name = "2027 겨울수련회";
    assertThat(DesignFacts.place(name, "경기도 가평군 설악면 유명산길 61-43 푸른숲청소년수련원 대강당"))
        .isEqualTo("가평 푸른숲청소년수련원 대강당");
    assertThat(DesignFacts.place(name, "서울특별시 강남구 테헤란로 12 (역삼동) 한빛교회")).isEqualTo("서울 한빛교회");
    assertThat(DesignFacts.place(name, "경기 광주시 도척면 진우리 123-4, 새숲수양관")).isEqualTo("광주 새숲수양관");
    assertThat(DesignFacts.place(name, "수원시 팔달구 중앙로 12번길 3 한빛교회")).isEqualTo("수원 한빛교회");
    assertThat(DesignFacts.place(name, "강원특별자치도 춘천시 호반길 7 춘천한마음교회")).isEqualTo("춘천한마음교회");
    // An address alone, or a place that only looks like one, stays as the operator wrote it.
    for (String place :
        List.of(
            "경기도 가평군 설악면 유명산길 61-43",
            "서울 강남구 테헤란로 12 3층",
            "가평 푸른숲수련원",
            "본관 2층 세미나실",
            "서울 2캠퍼스 대강당",
            "부산 해운대 호텔 3층 그랜드홀")) {
      assertThat(DesignFacts.place(name, place)).isEqualTo(place);
    }
  }

  @Test
  void everyPictureRunsToItsEdges() {
    assertThat(
            List.of(
                DesignScene.portrait("x"),
                DesignScene.landscape("x"),
                DesignScene.banner("x", "y"),
                DesignScene.banner(null, "x"),
                DesignScene.repaint("x")))
        .allSatisfy(sent -> assertThat(sent).contains("no border").endsWith("x"));
  }

  @Test
  void aSignStaysEmptyInTheMiddle() {
    assertThat(List.of(DesignScene.sign("x", "y"), DesignScene.sign(null, "x")))
        .allSatisfy(
            sent ->
                assertThat(sent)
                    .contains("no text")
                    .contains("middle is covered by the scene's own ground color")
                    .endsWith("x"));
    assertThat(DesignScene.sign("x", "y")).doesNotContain("throw away");
  }

  @Test
  void theSceneLosesNamesNumbersAndContacts() {
    String sent =
        DesignScene.portrait(
            "A lake at dawn for 한빛교회, 2027.2.25, call 010-1234-5678 or a@b.kr, 3 small boats");
    assertThat(sent)
        .startsWith("Vertical poster illustration, no text")
        .contains("A lake at dawn for")
        .contains("3 small boats")
        .doesNotContain("한빛")
        .doesNotContain("2027")
        .doesNotContain("5678")
        .doesNotContain("@");
    assertThat(DesignScene.clean("word ".repeat(1000)).length()).isLessThanOrEqualTo(2400);
  }

  private static JsonNode poster(String slots) {
    return JSON.readTree(
        "{\"font\":\"brush\",\"palette\":{\"paper\":\"#fafafa\",\"ink\":\"red\",\"color\":\"#123456\"},"
            + "\"poster\":["
            + slots
            + "]}");
  }

  private static String slot(String name, String text, String more) {
    return "{\"slot\":\""
        + name
        + "\",\"text\":\""
        + text
        + "\",\"x\":100,\"y\":300,\"size\":200"
        + more
        + "}";
  }

  @Test
  void keepsKnownSlotsAndPutsNumbersInRange() {
    ObjectNode letters =
        DesignLetters.poster(
            poster(
                slot(
                        "title",
                        "첫 소리",
                        ",\"rotate\":400,\"tracking\":-3,\"font\":\"comic\",\"weight\":650,"
                            + "\"color\":\"url(x)\",\"align\":\"middle\",\"extra\":1")
                    + ","
                    + slot("dates", "3.1", ",\"x\":9000")
                    + ","
                    + slot("speaker", "김목사", "")
                    + ",{\"slot\":\"place\",\"size\":\"big\"}"),
            "첫 소리");
    assertThat(letters.at("/font").asString()).isEqualTo("brush");
    assertThat(letters.at("/palette/ink").asString()).isEqualTo("#111111");
    assertThat(letters.at("/palette/onArt").asString()).isEqualTo("#ffffff");
    assertThat(letters.at("/poster").size()).isEqualTo(2);
    JsonNode title = letters.at("/poster/0");
    assertThat(title.get("text").asString()).isEqualTo("첫 소리");
    assertThat(title.get("rotate").asDouble()).isEqualTo(90);
    assertThat(title.get("tracking").asDouble()).isEqualTo(-0.1);
    assertThat(title.get("font").asString()).isEqualTo("gothic");
    assertThat(title.get("weight").asInt()).isEqualTo(700);
    assertThat(title.get("color").asString()).isEqualTo("#ffffff");
    assertThat(title.get("align").asString()).isEqualTo("left");
    assertThat(title.has("extra")).isFalse();
    // the app lays the event's own words; what the model wrote there is dropped
    assertThat(letters.at("/poster/1/text").asString()).isEmpty();
    assertThat(letters.at("/poster/1/x").asDouble()).isEqualTo(1000);
  }

  @Test
  void whereTheSmallWordsBreakIsKept() {
    JsonNode poster =
        DesignLetters.poster(
                poster(
                    slot("title", "첫 소리", "")
                        + ","
                        + slot("event", " 2027 연합회 주최\\n겨울수련회 ", "")
                        + ","
                        + slot("place", "가\\n".repeat(200), "")),
                "첫 소리")
            .get("poster");
    assertThat(poster.at("/1/text").asString()).isEqualTo("2027 연합회 주최\n겨울수련회");
    assertThat(poster.at("/2/text").asString()).isEmpty();
  }

  @Test
  void theTitleLinesAlwaysSayTheTitle() {
    // split differently, still the title: kept
    JsonNode kept =
        DesignLetters.poster(
            poster(slot("title", "모든 것을", "") + "," + slot("title", "새롭게", "")), "모든 것을 새롭게");
    assertThat(kept.at("/poster/0/text").asString()).isEqualTo("모든 것을");
    // another word: the title over the same lines
    JsonNode put =
        DesignLetters.poster(
            poster(
                slot("title", "모두", "")
                    + ","
                    + slot("title", "새로", "")
                    + ","
                    + slot("title", "!", "")
                    + ","
                    + slot("title", "!!", "")),
            "모든 것을 새롭게");
    assertThat(put.at("/poster").size()).isEqualTo(3);
    assertThat(put.at("/poster/0/text").asString()).isEqualTo("모든");
    assertThat(put.at("/poster/2/text").asString()).isEqualTo("새롭게");
    assertThat(DesignLetters.lines("하나 둘 셋 넷 다섯", 2)).isEqualTo(List.of("하나 둘 셋", "넷 다섯"));
  }

  @Test
  void aShapeWithoutATitleIsNoDesign() {
    assertThat(DesignLetters.poster(poster(slot("dates", "", "")), "첫 소리")).isNull();
    assertThat(DesignLetters.poster(JSON.readTree("[]"), "첫 소리")).isNull();
    String title = slot("title", "첫 소리", "");
    assertThat(
            DesignLetters.wide(
                JSON.readTree("{\"card\":[" + title + "],\"tag\":[" + title + "],\"banner\":[]}"),
                "첫 소리"))
        .isNull();
    JsonNode wide =
        DesignLetters.wide(
            JSON.readTree(
                "{\"card\":["
                    + title
                    + "],\"tag\":["
                    + title
                    + "],\"banner\":["
                    + title
                    + "],\"bannerColor\":\"#0a0b0c\",\"bannerY\":7}"),
            "첫 소리");
    assertThat(wide.get("bannerColor").asString()).isEqualTo("#0a0b0c");
    assertThat(wide.get("bannerY").asDouble()).isEqualTo(1);
  }
}
