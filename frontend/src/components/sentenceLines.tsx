import { Fragment, type ReactNode } from "react";

// A sentence ends at ., ?, ! or … followed by a space. Numbers like "1.5" and "v2.0" have no space after the dot.
const SENTENCE_END = /(?<=[.?!…])\s+(?=\S)/u;

/**
 * Puts each sentence of a short piece of copy on its own line, so a line never ends halfway through
 * the second sentence. The space before each break stays, so the text reads (and matches in tests)
 * exactly as the one-line string.
 */
// A one-word answer such as "네." or "아니요." stays on the line of the sentence after it.
const SHORT_SENTENCE = 4;

export function sentenceLines(text: string): ReactNode {
  const sentences = text.split(SENTENCE_END).reduce<string[]>((lines, sentence) => {
    const previous = lines.at(-1);
    if (previous !== undefined && previous.length <= SHORT_SENTENCE) lines[lines.length - 1] = `${previous} ${sentence}`;
    else lines.push(sentence);
    return lines;
  }, []);
  if (sentences.length < 2) return text;
  return sentences.map((sentence, index) => (
    <Fragment key={index}>
      {sentence}
      {index < sentences.length - 1 ? (
        <>
          {" "}
          <br />
        </>
      ) : null}
    </Fragment>
  ));
}
