package app.scene.ai;

import java.util.ArrayList;
import java.util.List;

/**
 * Reads the model's JSON while it is still being written (#1363) and hands out each item of its
 * list the moment its closing brace arrives. The shape is the one the request asks for: one array
 * in one object ({@code {"tasks": [{…}, {…}]}}), so an item is an object inside an array inside the
 * outer object. It only finds where an item ends; parsing it is the caller's.
 */
public final class FinishedItems {

  /** Outer object, the array, the item. */
  private static final int ITEM_DEPTH = 3;

  private final StringBuilder item = new StringBuilder();
  private int depth;
  private boolean inString;
  private boolean escaped;

  /** The next piece of the answer; returns the JSON of every item it completed, in order. */
  public List<String> add(String piece) {
    List<String> finished = new ArrayList<>();
    for (int i = 0; i < piece.length(); i++) {
      char c = piece.charAt(i);
      if (!inString && (c == '{' || c == '[')) {
        depth++;
      }
      if (depth >= ITEM_DEPTH) {
        item.append(c);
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
        if (depth == ITEM_DEPTH - 1) {
          finished.add(item.toString());
          item.setLength(0);
        }
      }
    }
    return finished;
  }
}
