package app.scene.event.group;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * DEC-112 §2 (2026-12-11, #1098): a default "N조" name reads the group's board position, and an
 * operator's own name stays while still taking up a position.
 */
class GroupNameTest {

  @Test
  void onlyExactlyNumberedNamesAreDefault() {
    assertThat(GroupService.isDefaultName("1조")).isTrue();
    assertThat(GroupService.isDefaultName("12조")).isTrue();
    for (String own : List.of("찬양팀", "청년1팀", "01조", "0조", "1 조", " 1조", "1조a", "조", "1")) {
      assertThat(GroupService.isDefaultName(own)).as(own).isFalse();
    }
  }

  @Test
  void deletingAMiddleGroupPullsTheLaterOnesForward() {
    List<Group> board = groups("1조", "2조", "4조", "5조");
    assertThat(names(board, GroupService.renumbering(board)))
        .containsExactly("1조", "2조", "3조", "4조");
    assertThat(GroupService.renumbering(board)).hasSize(2);
  }

  @Test
  void swappingTwoGroupsLeavesTheNamesInPlace() {
    List<Group> board = groups("1조", "3조", "2조", "4조");
    Map<UUID, String> plan = GroupService.renumbering(board);
    assertThat(plan).containsOnlyKeys(board.get(1).groupId(), board.get(2).groupId());
    assertThat(names(board, plan)).containsExactly("1조", "2조", "3조", "4조");
  }

  @Test
  void movingAGroupBackShiftsTheOnesBetween() {
    // 2조 dragged behind 4조: it becomes 4조, and 3조·4조 become 2조·3조.
    List<Group> board = groups("1조", "3조", "4조", "2조", "5조");
    assertThat(names(board, GroupService.renumbering(board)))
        .containsExactly("1조", "2조", "3조", "4조", "5조");
  }

  @Test
  void ownNamesStayButStillCountAPosition() {
    List<Group> board = groups("1조", "찬양팀", "2조", "01조");
    assertThat(names(board, GroupService.renumbering(board)))
        .containsExactly("1조", "찬양팀", "3조", "01조");
  }

  @Test
  void aNumberedBoardNeedsNoChange() {
    assertThat(GroupService.renumbering(groups("1조", "찬양팀", "3조"))).isEmpty();
    assertThat(GroupService.renumbering(List.of())).isEmpty();
    assertThat(GroupService.positionName(0)).isEqualTo("1조");
    assertThat(GroupService.positionName(15)).isEqualTo("16조");
  }

  @Test
  void anotherGroupWordNamesAndRenamesTheDefaults() {
    assertThat(GroupService.isDefaultName("2반", "반")).isTrue();
    assertThat(GroupService.isDefaultName("2조", "반")).isFalse();
    assertThat(GroupService.isDefaultName("반", "반")).isFalse();
    assertThat(GroupService.positionName(2, "팀")).isEqualTo("3팀");
    // #1302: 조 → 반 renames the default names and keeps the operator's own.
    List<Group> board = groups("1조", "찬양팀", "3조", "01조");
    assertThat(names(board, GroupService.renumbering(board, "조", "반")))
        .containsExactly("1반", "찬양팀", "3반", "01조");
  }

  private static List<Group> groups(String... names) {
    List<Group> out = new ArrayList<>();
    for (int i = 0; i < names.length; i++) {
      out.add(new Group(UUID.randomUUID(), names[i], i, 0));
    }
    return out;
  }

  private static List<String> names(List<Group> board, Map<UUID, String> plan) {
    return board.stream().map(g -> plan.getOrDefault(g.groupId(), g.name())).toList();
  }
}
