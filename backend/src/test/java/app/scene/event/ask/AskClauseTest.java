package app.scene.event.ask;

import static org.assertj.core.api.Assertions.assertThat;

import app.scene.event.ask.AskFacet.Place;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** How a condition reads before 사람 and before another condition. */
class AskClauseTest {

  private static final UUID ONE = UUID.randomUUID();
  private static final UUID TWO = UUID.randomUUID();
  private static final UUID THREE = UUID.randomUUID();

  @Test
  void readsAsAPersonSaysIt() {
    assertThat(clause(AskFacets.ARRIVAL, "도착", "미도착", AskFacets.NOT_YET, false).phrase(true))
        .isEqualTo("아직 안 왔고");
    assertThat(clause(AskFacets.ARRIVAL, "도착", "도착", AskFacets.ARRIVED, false).phrase(false))
        .isEqualTo("도착한");
    assertThat(clause(AskFacets.GROUP, "조", "2조", "a", true).phrase(false)).isEqualTo("2조가 아닌");
    assertThat(clause(AskFacets.RIDE_OUT, "갈 때 차량", "3호차", "a", false).phrase(true))
        .isEqualTo("3호차를 타고");
    assertThat(clause(AskFacets.ROOM, "방", "은혜관 201호", "a", true).phrase(false))
        .isEqualTo("은혜관 201호를 안 쓰는");
    assertThat(clause(AskFacets.FEE, "회비", "확인됨", AskFacets.PAID, true).phrase(false))
        .isEqualTo("회비를 안 낸");
    assertThat(clause(AskFacets.LEADER, "조장", "조장", AskFacets.YES, false).phrase(false))
        .isEqualTo("조장인");
    assertThat(clause("q1", "티셔츠", "L", "o1", false).phrase(false)).isEqualTo("‘티셔츠’에 L를 고른");
  }

  @Test
  void withoutAPlaceIsOnlyWhoNeedsOne() {
    AskFacet rides =
        new AskFacet(
            AskFacets.RIDE_OUT,
            "갈 때 차량",
            List.of(new Place("a", "1호차")),
            Map.of(ONE, Set.of("a")),
            Set.of(TWO));
    AskClause none = new AskClause(rides, Set.of(), true, false);

    assertThat(none.matches(ONE)).isFalse();
    assertThat(none.matches(TWO)).isTrue();
    // 자차로 오는 사람은 차량이 필요 없다.
    assertThat(none.matches(THREE)).isFalse();
    assertThat(none.phrase(false)).isEqualTo("갈 때 차량이 없는");
    assertThat(rides.value(TWO)).isEqualTo("미배정");
    assertThat(rides.value(THREE)).isNull();
  }

  private static AskClause clause(String key, String word, String name, String id, boolean not) {
    return new AskClause(
        new AskFacet(key, word, List.of(new Place(id, name)), Map.of(), Set.of()),
        Set.of(id),
        false,
        not);
  }
}
