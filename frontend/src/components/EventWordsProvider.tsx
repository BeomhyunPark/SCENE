import type { ReactNode } from "react";
import type { EventWords } from "../api/eventWords";
import { WordsContext } from "./eventWordsContext";

export function EventWordsProvider({ words, children }: { words: EventWords; children: ReactNode }) {
  return <WordsContext.Provider value={words}>{children}</WordsContext.Provider>;
}
