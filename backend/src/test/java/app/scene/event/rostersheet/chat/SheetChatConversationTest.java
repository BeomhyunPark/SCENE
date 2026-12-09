package app.scene.event.rostersheet.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.MessageParam;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The conversation from #869, replayed without the network: the operator asks for a summary tab,
 * asks whether it updates itself, says "그렇게 바꿔줘", and asks for a nicer look. What goes out carries
 * the earlier turns and the tab the model made; what comes back may answer in words, edit that tab
 * and style it.
 */
class SheetChatConversationTest {

  private final JsonMapper json = JsonMapper.builder().build();

  static final List<List<String>> SUMMARY =
      List.of(
          List.of("구분", "인원"),
          List.of("전체", "=COUNTA(참가자!A:A)"),
          List.of("도착", "=COUNTIF(참가자!E:E,\"도착\")"));

  static final List<SheetChatModel.Turn> HISTORY =
      List.of(
          new SheetChatModel.Turn(
              "새 탭 만들어서 뭔가 추리고 싶은데 뭘 만들지 추천해줘", "TAB", "참가 현황을 한눈에 보는 요약 탭이에요.", "참가 요약", true),
          new SheetChatModel.Turn(
              "참가자 늘어날 때마다 자동 갱신되는 거 맞지?", "ANSWER", "네, 열 전체를 세서 새 참가자도 자동으로 들어가요.", "", false));

  @Test
  void earlierTurnsGoAsMessagesAndTheMadeTabWithItsCells() {
    SheetChatModel.Request request =
        new SheetChatModel.Request(
            "그럼 그렇게 바꿔줘",
            "열:\nA 참가자 [person] 값 비공개\n",
            null,
            HISTORY,
            List.of(new SheetChatModel.MadeTab("참가 요약", SUMMARY)));
    MessageCreateParams params =
        AnthropicSheetChatModel.params("claude-opus-5-5", request).rawParams();

    List<MessageParam> messages = params.messages();
    assertThat(messages).hasSize(5);
    assertThat(messages.get(0).role()).isEqualTo(MessageParam.Role.USER);
    assertThat(messages.get(0).toString()).contains("뭘 만들지 추천해줘");
    assertThat(messages.get(1).role()).isEqualTo(MessageParam.Role.ASSISTANT);
    assertThat(messages.get(1).toString()).contains("\"kind\":\"TAB\"").contains("참가 요약");
    // The tab was applied before the operator asked again.
    assertThat(messages.get(2).toString()).contains("적용했다").contains("자동 갱신");
    assertThat(messages.get(3).toString()).contains("ANSWER");
    String last = messages.get(4).toString();
    assertThat(last)
        .contains("그럼 그렇게 바꿔줘")
        .contains("<made_tabs>")
        .contains("탭 \"참가 요약\"")
        .contains("B2==COUNTA(참가자!A:A)")
        .doesNotContain("적용하지 않았다"); // an ANSWER changes nothing: no note.
  }

  @Test
  void oldTurnsShrinkToOneLineEach() {
    List<SheetChatModel.Turn> many = new java.util.ArrayList<>();
    for (int i = 0; i < 9; i++) {
      many.add(
          new SheetChatModel.Turn(
              "부탁 " + i + " " + "가".repeat(100), "ANSWER", "답 " + i, "", false));
    }
    MessageCreateParams params =
        AnthropicSheetChatModel.params(
                "m", new SheetChatModel.Request("지금", "열:\n", null, many, List.of()))
            .rawParams();

    // Six turns whole (12 messages) and the ask; the three older ones in front of the first.
    assertThat(params.messages()).hasSize(AnthropicSheetChatModel.HISTORY_FULL * 2 + 1);
    String first = params.messages().getFirst().toString();
    assertThat(first).contains("<earlier>").contains("부탁 0").contains("부탁 2").contains("…");
    // The older asks are cut short; the first kept one (부탁 3) is whole.
    assertThat(first.split("</earlier>")[0]).doesNotContain("가".repeat(100));
    assertThat(first.split("</earlier>")[1]).contains("부탁 3 " + "가".repeat(100));
    assertThat(params.messages().getLast().toString()).doesNotContain("<earlier>");
  }

  @Test
  void theInstructionsAskForWholeColumnsUniqueAndTheAppsTone() {
    String system = AnthropicSheetChatModel.SYSTEM;
    assertThat(system)
        .contains("항상 열 전체만")
        .contains("COUNTA(참가자!A:A)")
        .contains("UNIQUE(참가자!H:H)")
        .contains("EDIT_TAB")
        .contains("ANSWER")
        .contains("formats")
        .doesNotContain("1행~참가자 마지막 행 범위를 써도")
        .doesNotContain("~를 셉니다");
    String schema =
        AnthropicSheetChatModel.params("m", new SheetChatModel.Request("x", "열:\n", null))
            .rawParams()
            .outputConfig()
            .orElseThrow()
            .toString();
    assertThat(schema).contains("ANSWER, TAB, EDIT_TAB, CELLS, COLUMN, NONE").contains("formats");
  }

  @Test
  void anAnswerChangesNothing() throws Exception {
    SheetChat.Result result =
        SheetChat.checked(
            new SheetChatModel.Proposal("answer", " 네, 자동으로 들어가요. ", "", "", "", List.of()),
            5,
            List.of());
    assertThat(result.kind()).isEqualTo("ANSWER");
    assertThat(result.summary()).isEqualTo("네, 자동으로 들어가요.");
    assertThat(result.cells()).isEmpty();
    assertThatThrownBy(
            () ->
                SheetChat.checked(
                    new SheetChatModel.Proposal("ANSWER", " ", "", "", "", List.of()), 5))
        .isInstanceOf(SheetChatModel.Failure.class);
  }

  @Test
  void anEditNamesATabThatExistsAndMayOnlyRestyleIt() throws Exception {
    SheetChatModel.Proposal edit =
        new SheetChatModel.Proposal(
            "EDIT_TAB",
            "머리행을 굵게 하고 배경을 넣었어요.",
            "",
            "",
            "참가 요약",
            "",
            List.of(),
            List.of(
                new SheetChatModel.Format("a1:b1", true, "#E8F0FE", "", "center"),
                new SheetChatModel.Format(
                    "A2:B2", false, "#123456", "", ""), // off-palette: dropped
                new SheetChatModel.Format("ZZ9", true, "", "", "")), // not a tab cell: dropped
            List.of(
                new SheetChatModel.Rule("B", "eq", "0", "", "#5f6368", false),
                new SheetChatModel.Rule("B", "bogus", "0", "#f1f3f4", "", false)));
    SheetChat.Result result = SheetChat.checked(edit, 5, List.of("참가 요약"));
    assertThat(result.kind()).isEqualTo("EDIT_TAB");
    assertThat(result.tabName()).isEqualTo("참가 요약");
    assertThat(result.cells()).isEmpty();
    assertThat(result.formats())
        .containsExactly(new SheetChatModel.Format("A1:B1", true, "#e8f0fe", "", "center"));
    assertThat(result.rules())
        .containsExactly(new SheetChatModel.Rule("B", "eq", "0", "", "#5f6368", false));

    assertThatThrownBy(() -> SheetChat.checked(edit, 5, List.of("다른 탭")))
        .isInstanceOf(SheetChatModel.Failure.class)
        .hasMessage("no such tab");
    SheetChatModel.Proposal empty =
        new SheetChatModel.Proposal(
            "EDIT_TAB", "", "", "", "참가 요약", "", List.of(), List.of(), List.of());
    assertThatThrownBy(() -> SheetChat.checked(empty, 5, List.of("참가 요약")))
        .isInstanceOf(SheetChatModel.Failure.class);
  }

  @Test
  void historyAndMadeTabsAreReadWithLimits() {
    var history =
        SheetChat.history(
            json.readTree(
                "[{\"ask\":\"a\",\"kind\":\"TAB\",\"summary\":\"s\",\"tabName\":\"t\",\"applied\":true}]"));
    assertThat(history).containsExactly(new SheetChatModel.Turn("a", "TAB", "s", "t", true));
    assertThatThrownBy(
            () -> SheetChat.history(json.readTree("[{\"ask\":\"a\",\"kind\":\"DROP\"}]")))
        .isInstanceOf(SceneException.class);
    StringBuilder many = new StringBuilder("[");
    for (int i = 0; i < 25; i++) {
      many.append(i == 0 ? "" : ",")
          .append("{\"ask\":\"q")
          .append(i)
          .append("\",\"kind\":\"NONE\"}");
    }
    var kept = SheetChat.history(json.readTree(many.append("]").toString()));
    assertThat(kept).hasSize(SheetChat.HISTORY_MAX);
    assertThat(kept.getLast().ask()).isEqualTo("q24");

    var tabs = SheetChat.madeTabs(json.readTree("[{\"name\":\"요약\",\"cells\":[[\"a\",\"=B1\"]]}]"));
    assertThat(tabs)
        .containsExactly(new SheetChatModel.MadeTab("요약", List.of(List.of("a", "=B1"))));
    assertThatThrownBy(
            () -> SheetChat.madeTabs(json.readTree("[{\"name\":\"요약\",\"cells\":[[1]]}]")))
        .isInstanceOf(SceneException.class);
  }

  @Test
  void fixedValuesOfAColumnGoOutUnlessTheColumnIsPrivate() {
    String sheet =
        """
        {"participantRows": 4, "operatorRows": 0,
         "columns": [
          {"letter":"A","label":"참가자","type":"person","distinct":4,"blank":0,"values":null},
          {"letter":"B","label":"현재 상태","type":"status","distinct":2,"blank":0,
           "values":[{"value":"도착","count":3},{"value":"미도착","count":1}],
           "options":["미도착","도착 예정","도착"]},
          {"letter":"C","label":"연락처","type":"choice","distinct":1,"blank":0,"values":null,
           "options":["010-1111-2222"]}
         ]}
        """;
    String text = SheetContext.read(json.readTree(sheet)).describe();
    assertThat(text).contains("B 현재 상태 [status]").contains("고를 수 있는 값: 미도착, 도착 예정, 도착");
    assertThat(text).doesNotContain("010-1111-2222");
  }
}
