package app.scene.event.task.suggest;

import java.util.ArrayList;
import java.util.List;

/**
 * Reads the model's JSON while it is still being written (#1363) and hands out each task object the
 * moment its closing brace arrives. The shape is the one the request asks for: {@code {"tasks":
 * [{…}, {…}]}}, so a task is an object inside an array inside the outer object. It only finds where
 * a task ends; parsing it is the caller's.
 */
final class FinishedTasks {

  /** Outer object, the array, the task. */
  private static final int TASK_DEPTH = 3;

  private final StringBuilder task = new StringBuilder();
  private int depth;
  private boolean inString;
  private boolean escaped;

  /** The next piece of the answer; returns the JSON of every task it completed, in order. */
  List<String> add(String piece) {
    List<String> finished = new ArrayList<>();
    for (int i = 0; i < piece.length(); i++) {
      char c = piece.charAt(i);
      if (!inString && (c == '{' || c == '[')) {
        depth++;
      }
      if (depth >= TASK_DEPTH) {
        task.append(c);
      }
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c == '\\') {
          escaped = true;
        } else if (c == '"') {
          inString = false;
        }
      } else if (c == '"') {
        inString = true;
      } else if (c == '}' || c == ']') {
        depth--;
        if (depth == TASK_DEPTH - 1) {
          finished.add(task.toString());
          task.setLength(0);
        }
      }
    }
    return finished;
  }
}
