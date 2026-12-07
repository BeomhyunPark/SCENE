package app.scene.event.notice.polish;

import java.util.Optional;

/**
 * The voice the operator picks for "다듬기" (DEC-099). The sentences are fixed here, so nothing the
 * operator wrote ever becomes part of the instructions. {@link #DEFAULT} is the wording the
 * instructions had before tones existed.
 */
public enum Tone {
  DEFAULT("해요체 존댓말, 짧은 문장. 언제·어디서·무엇을 하는지를 먼저 쓴다.", ", 이모지는 쓰지 않는다."),
  FORMAL("합니다체 존댓말, 격식 있는 안내문. 시각은 \"18시 10분\"처럼 쓴다. 언제·어디서·무엇을 하는지를 먼저 쓴다.", ", 이모지는 쓰지 않는다."),
  FRIENDLY(
      "청년부 단체방에서 말하듯 다정한 해요체. 부드럽고 짧은 문장으로, 언제·어디서·무엇을 하는지를 먼저 쓴다.",
      "는 쓰지 않는다. 이모지는 글 전체에서 많아야 1~2개만 쓴다."),
  BRIEF(
      "짧고 단호하게. 줄마다 한 가지만 쓰고 군더더기 인사말은 뺀다. \"[변경] 저녁 18:10 · 본관 식당\"처럼 짧은 줄 위주로 쓴다.",
      ", 이모지는 쓰지 않는다.");

  private final String style;
  private final String markdownTail;

  Tone(String style, String markdownTail) {
    this.style = style;
    this.markdownTail = markdownTail;
  }

  /** The line that tells the model how to sound. */
  String style() {
    return style;
  }

  /** What follows "마크다운(#, **, 표)" on the format line: whether emoji are allowed. */
  String markdownTail() {
    return markdownTail;
  }

  /** The exact names only; anything else is {@code empty}. */
  static Optional<Tone> parse(String name) {
    for (Tone tone : values()) {
      if (tone.name().equals(name)) {
        return Optional.of(tone);
      }
    }
    return Optional.empty();
  }
}
