package app.scene.event.rostersheet.chat;

import java.util.List;

/**
 * One call to the model that writes a formula for the 참가 현황 sheet (#856). The real one is {@link
 * AnthropicSheetChatModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface SheetChatModel {

  /**
   * What goes out: the operator's ask, the sheet's shape as {@link SheetContext#describe} wrote it
   * (letters, labels, types, value summaries, pseudonymous sample rows; never a name, a contact, a
   * memo or free text), and, on a second try, the earlier proposal with why the screen refused it.
   */
  record Request(String message, String sheet, String retry) {}

  /**
   * What the model proposes. {@code kind} is {@code CELLS} (a small table under the sheet), {@code
   * COLUMN} (a new operator column with one formula per participant row), {@code TAB} (a new free
   * tab named {@code tabName}, {@code cells} from its A1; #855), or {@code NONE} (it cannot help;
   * {@code summary} says why). Every cell is text: the screen parses the formulas.
   */
  record Proposal(
      String kind,
      String summary,
      String columnLabel,
      String formula,
      String tabName,
      List<List<String>> cells) {}

  record Reply(Proposal proposal, long inputTokens, long outputTokens) {}

  /** The call did not give a usable proposal (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply propose(Request request) throws Failure;
}
