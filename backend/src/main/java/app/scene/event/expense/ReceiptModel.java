package app.scene.event.expense;

import java.util.List;

/**
 * One call to the model that reads a receipt photo (DEC-159). The real one is {@link
 * AnthropicReceiptModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface ReceiptModel {

  /**
   * The photo ({@code image/jpeg}, {@code image/png} or {@code image/webp}, base64), the event's
   * days ({@code 2027-02-25}) so a year-less date can be placed, and the categories to choose from.
   */
  record Request(String mediaType, String base64, List<String> days, List<String> categories) {
    @Override
    public String toString() {
      return "Request[" + mediaType + ", " + base64.length() + " chars]";
    }
  }

  /**
   * What the model wrote, every field as text: the code decides whether they hold ({@link
   * ExpenseService}). {@code sure} false when the photo is blurred, cut off or not a receipt.
   */
  record Reply(
      String date,
      String store,
      String total,
      String category,
      boolean sure,
      long inputTokens,
      long outputTokens) {}

  /** The call did not give a usable answer (timeout, API error, refusal, cut off). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  Reply read(Request request) throws Failure;
}
