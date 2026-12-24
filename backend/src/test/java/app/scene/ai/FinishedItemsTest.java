package app.scene.event.task.suggest;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Each task comes out once, whole, whatever the pieces the answer arrives in (#1363). */
class FinishedTasksTest {

  private static final String FIRST =
      "{\"title\":\"괄호 } ] \\\" 있는 제목\",\"checklist\":[\"하나\",\"둘 {\"],\"daysBefore\":7}";
  private static final String SECOND = "{\"title\":\"정산\",\"checklist\":[],\"daysBefore\":-1}";
  private static final String WHOLE = "{\"tasks\": [" + FIRST + ",\n " + SECOND + "]}";

  @Test
  void findsTheSameTasksInPiecesOfAnySize() {
    for (int size = 1; size <= WHOLE.length(); size++) {
      FinishedTasks tasks = new FinishedTasks();
      List<String> found = new ArrayList<>();
      for (int at = 0; at < WHOLE.length(); at += size) {
        found.addAll(tasks.add(WHOLE.substring(at, Math.min(WHOLE.length(), at + size))));
      }
      assertThat(found).as("pieces of %d", size).containsExactly(FIRST, SECOND);
    }
  }

  @Test
  void aTaskComesOutAtItsClosingBraceAndAnUnfinishedOneNever() {
    FinishedTasks tasks = new FinishedTasks();
    assertThat(tasks.add("{\"tasks\":[" + FIRST.substring(0, FIRST.length() - 1))).isEmpty();
    assertThat(tasks.add("}")).containsExactly(FIRST);
    assertThat(tasks.add(",{\"title\":\"잘린")).isEmpty();
  }
}
