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
   * memo or free text), on a second try the earlier proposal with why the screen refused it, and
   * this panel's conversation so far (#869): the earlier asks with what the model answered, and the
   * tabs it made or changed with the cells it wrote. Nothing in the history is read from the sheet.
   */
  record Request(
      String message, String sheet, String retry, List<Turn> history, List<MadeTab> tabs) {

    public Request(String message, String sheet, String retry) {
      this(message, sheet, retry, List.of(), List.of());
    }
  }

  /**
   * One earlier turn of this panel (#869): the operator's ask and what came back. {@code applied}
   * says whether the operator pressed "적용".
   */
  record Turn(String ask, String kind, String summary, String tabName, boolean applied) {}

  /** A tab this conversation made or changed (#869), with the cells the model last wrote in it. */
  record MadeTab(String name, List<List<String>> cells) {}

  /**
   * What the model proposes. {@code kind} is {@code CELLS} (a small table under the sheet), {@code
   * COLUMN} (a new operator column with one formula per participant row), {@code TAB} (a new free
   * tab named {@code tabName}, {@code cells} from its A1; #855), {@code EDIT_TAB} (the existing tab
   * {@code tabName} rewritten from its A1, renamed to {@code newTabName} when set; #869), {@code
   * ANSWER} (words only, no change; #869) or {@code NONE} (it cannot help; {@code summary} says
   * why). Every cell is text: the screen parses the formulas. {@code formats} and {@code rules}
   * style a TAB or EDIT_TAB with the sheet's own formats (#869).
   */
  record Proposal(
      String kind,
      String summary,
      String columnLabel,
      String formula,
      String tabName,
      String newTabName,
      List<List<String>> cells,
      List<Format> formats,
      List<Rule> rules) {

    public Proposal(
        String kind,
        String summary,
        String columnLabel,
        String formula,
        String tabName,
        List<List<String>> cells) {
      this(kind, summary, columnLabel, formula, tabName, "", cells, List.of(), List.of());
    }
  }

  /** Bold, fill, text colour and alignment over an A1 range of the tab ("A1", "A1:C1"). */
  record Format(String range, boolean bold, String fill, String color, String align) {}

  /** A conditional format on one column of the tab, as the sheet's own rules. */
  record Rule(String column, String op, String value, String fill, String color, boolean bold) {}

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
