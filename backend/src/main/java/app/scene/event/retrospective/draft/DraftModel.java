package app.scene.event.retrospective.draft;

import java.util.List;

/**
 * One call to the model that drafts a retrospective (DEC-101). The real one is {@link
 * AnthropicDraftModel}; tests replace it, so no test reaches the Anthropic API.
 */
public interface DraftModel {

  /** The three lists and the tokens used. */
  record Reply(
      List<String> wentWell,
      List<String> toImprove,
      List<String> nextTime,
      long inputTokens,
      long outputTokens) {}

  /** The call did not give a usable draft (timeout, API error, refusal, cut off, empty). */
  final class Failure extends Exception {
    private static final long serialVersionUID = 1L;

    public Failure(String reason) {
      super(reason);
    }

    public Failure(String reason, Throwable cause) {
      super(reason, cause);
    }
  }

  /** {@code material} is {@link DraftMaterials#read}'s text, the only event data that goes out. */
  Reply draft(String material) throws Failure;
}
