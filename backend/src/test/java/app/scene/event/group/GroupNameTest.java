package app.scene.event.group;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** DEC-112 §2: a new group is named with the smallest unused "N조". */
class GroupNameTest {

  @Test
  void takesTheSmallestUnusedNumber() {
    assertThat(GroupService.nextGroupName(List.of())).isEqualTo("1조");
    assertThat(GroupService.nextGroupName(List.of("1조", "3조"))).isEqualTo("2조");
    assertThat(GroupService.nextGroupName(List.of("찬양조", "청년1팀"))).isEqualTo("1조");
  }

  @Test
  void refillsADeletedMiddleGroupBeforeGoingPastTheEnd() {
    List<String> names = new ArrayList<>();
    for (int i = 1; i <= 15; i++) {
      if (i != 8) {
        names.add(i + "조");
      }
    }
    String first = GroupService.nextGroupName(names);
    assertThat(first).isEqualTo("8조");
    names.add(first);
    assertThat(GroupService.nextGroupName(names)).isEqualTo("16조");
  }
}
