package app.scene.event.rostersheet.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.scene.common.error.SceneException;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** What the model may see of the sheet (#856): the rules hold even when the screen sends more. */
class SheetContextTest {

  private final JsonMapper json = JsonMapper.builder().build();

  /** A screen that sends every value, private ones included. */
  static final String LEAKY =
      """
      {"participantRows": 3, "operatorRows": 1,
       "columns": [
        {"letter":"A","label":"이름","type":"person","distinct":3,"blank":0,
         "values":[{"value":"김철수","count":1}]},
        {"letter":"B","label":"휴대폰","type":"choice","distinct":3,"blank":0,
         "values":[{"value":"010-1234-5678","count":1}]},
        {"letter":"C","label":"또래","type":"category","distinct":2,"blank":0,
         "values":[{"value":"중1","count":2},{"value":"중2","count":1}]},
        {"letter":"D","label":"하고 싶은 말","type":"text","distinct":3,"blank":0,
         "values":[{"value":"비밀 고민","count":1}]},
        {"letter":"E","label":"운영 메모","type":"memo","distinct":1,"blank":2,
         "values":[{"value":"회비 미납","count":1}]},
        {"letter":"F","label":"알레르기 여부","type":"choice","distinct":2,"blank":0,
         "values":[{"value":"땅콩","count":1}]},
        {"letter":"G","label":"셔틀","type":"multi","distinct":2,"blank":1,
         "values":[{"value":"갈 때","count":2},{"value":"올 때","count":1},
                   {"value":"기타: 엄마 차로 감","count":1}]},
        {"letter":"H","label":"확인","type":"sheet","distinct":11,"blank":0,
         "values":[{"value":"서울시 어딘가","count":1}]}
       ],
       "samples": [
        ["김철수","010-1234-5678","중1","비밀 고민","회비 미납","땅콩","갈 때, 올 때","서울시 어딘가"],
        ["이영희","010-0000-0000","중3","","","","",""]
       ]}
      """;

  @Test
  void privateValuesNeverReachTheDescription() {
    SheetContext context = SheetContext.read(json.readTree(LEAKY));
    String text = context.describe();

    assertThat(text)
        .contains("A 이름 [person]")
        .contains("C 또래 [category] 값: \"중1\" 2, \"중2\" 1")
        .contains("G 셔틀 [multi] 값: \"갈 때\" 2, \"올 때\" 1, \"기타\" 1")
        .contains("1~3행은 참가자")
        .contains("4~4행은 운영자가 만든 행")
        .contains("5행부터")
        .contains("참가자1")
        .contains("G=갈 때, 올 때");
    for (String secret :
        new String[] {
          "김철수",
          "이영희",
          "010-1234-5678",
          "엄마 차",
          "010-0000-0000",
          "비밀 고민",
          "회비 미납",
          "땅콩",
          "서울시",
          "중3"
        }) {
      assertThat(text).doesNotContain(secret);
    }
  }

  @Test
  void privateLabelsFollowTheFieldPrivacyKeywords() {
    assertThat(SheetContext.privateLabel("보호자 연락처")).isTrue();
    assertThat(SheetContext.privateLabel("집 주소")).isTrue();
    assertThat(SheetContext.privateLabel("복용 약")).isTrue();
    assertThat(SheetContext.privateLabel("종교 유무")).isTrue();
    assertThat(SheetContext.privateLabel("또래")).isFalse();
    assertThat(SheetContext.privateLabel("도착 예정")).isFalse();
  }

  /**
   * The question bundles' sensitive titles (DEC-129, #1225) never send their values to the model.
   */
  @Test
  void questionBundleTitlesArePrivate() {
    for (String label : List.of("보호자 이름", "보호자 관계", "비상 연락처", "알레르기·복용약", "여권 영문 이름", "여권 만료일")) {
      assertThat(SheetContext.privateLabel(label)).as(label).isTrue();
    }
    assertThat(SheetContext.privateLabel("학년")).isFalse();
  }

  @Test
  void malformedShapeIsRefused() {
    assertThatThrownBy(() -> SheetContext.read(json.readTree("{\"participantRows\":1}")))
        .isInstanceOf(SceneException.class);
    assertThatThrownBy(
            () ->
                SheetContext.read(
                    json.readTree(
                        "{\"participantRows\":1,\"operatorRows\":0,\"columns\":"
                            + "[{\"letter\":\"a1\",\"label\":\"x\",\"type\":\"choice\",\"distinct\":0,\"blank\":0}]}")))
        .isInstanceOf(SceneException.class);
  }
}
