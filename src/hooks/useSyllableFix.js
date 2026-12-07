import { createContext, useContext } from 'react';
import { splitOfWord } from '../utils/syllableSplit';

/**
 * Set by the practice screen when the grown-up practicing cannot edit the list (a child's list they
 * joined with an invite code): { listId, splitFor(word) }. Null everywhere else, so the flag menu
 * offers "Syllables look wrong" only where the user cannot just edit the word.
 */
export const SyllableFixContext = createContext(null);
export const useSyllableFix = () => useContext(SyllableFixContext);

/**
 * The context value for the practice screen: only for a grown-up (not kid mode), signed in, practicing
 * with a child profile, on a list they cannot edit (`readOnly`: it was assigned by someone else).
 */
export function syllableFixFor({ readOnly, kidMode, isLoggedIn, activeLearner, words, listId }) {
  if (!readOnly || kidMode || !isLoggedIn || activeLearner?.kind !== 'managed') return null;
  const byWord = new Map((words || []).map(w => [w.word, splitOfWord(w)]));
  return { listId, splitFor: (w) => byWord.get(w) || null };
}
