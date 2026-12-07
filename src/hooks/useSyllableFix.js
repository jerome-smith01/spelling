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
 * The context value for the practice screen: only for a signed-in grown-up practicing with a child
 * profile (in kid mode too, via Practice as), on a list they cannot edit (`readOnly`: it was assigned by
 * someone else). The list owner reviews every suggestion, so a child's tap changes nothing by itself.
 * `kid` keeps the onboarding tip off in kid mode, so the app does not teach the child to use it.
 */
export function syllableFixFor({ readOnly, kidMode, isLoggedIn, activeLearner, words, listId }) {
  if (!readOnly || !isLoggedIn || activeLearner?.kind !== 'managed') return null;
  const byWord = new Map((words || []).map(w => [w.word, splitOfWord(w)]));
  return { listId, kid: !!kidMode, splitFor: (w) => byWord.get(w) || null };
}
