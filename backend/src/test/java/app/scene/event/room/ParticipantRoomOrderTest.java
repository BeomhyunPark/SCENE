package app.scene.event.room;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Roommates read 또래 first ("95 박미도"), so the list goes by 또래, then name (참가홈-기타). */
class ParticipantRoomOrderTest {

  private static MateRow mate(String name, String cohort) {
    return new MateRow(UUID.randomUUID(), name, cohort, null);
  }

  @Test
  void matesGoBy또래ThenNameWithNo또래Last() {
    List<MateRow> rows =
        new ArrayList<>(
            List.of(
                mate("박미도", "95"),
                mate("한방사", "98"),
                mate("한방삼", "98"),
                mate("한방오", "99"),
                mate("또래없음", null),
                mate("한방이", "97"),
                mate("한방일", "97")));
    rows.sort(ParticipantRoomService.MATE_ORDER);
    assertThat(rows.stream().map(row -> row.cohort() + " " + row.name()))
        .containsExactly("95 박미도", "97 한방이", "97 한방일", "98 한방사", "98 한방삼", "99 한방오", "null 또래없음");
  }
}
