import { createContext, useContext, useMemo } from "react";
import { DEFAULT_WORDS, sayer, type EventWords, type Say } from "../api/eventWords";

/**
 * The words of the event on screen (#1302). EventScreen gives the operator screens the event's own,
 * ParticipantShell the participant's; anything outside an event, and every test that renders a
 * component alone, reads 또래·집회·조.
 */
export const WordsContext = createContext<EventWords>(DEFAULT_WORDS);

export function useWords(): EventWords {
  return useContext(WordsContext);
}

/** The event's words as a tag: t`${name} 조장을 정했어요` says 교사 in a 반 event (#1302). */
export function useSay(): Say {
  const words = useWords();
  return useMemo(() => sayer(words), [words]);
}
