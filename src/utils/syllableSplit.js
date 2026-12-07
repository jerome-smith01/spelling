/**
 * Syllable splits as typed text: "hand-some". Used by the syllable fix suggestion (a grown-up who
 * cannot edit a list suggests a split) and by the owner's review cards that apply it to the list.
 * The server checks the same rules (spelling-tutor-api src/lib/syllableSuggestions.ts); keep them in sync.
 */

/** The split a parsed word currently has: [[h,a,n],[d,s,o,m,e]] -> "han-dsome". */
export const splitOfWord = (w) => (w?.syllables || []).map(s => s.map(l => l.char).join('')).join('-');

/** Clean what a person typed: case, spaces and dots do not matter; repeated dashes become one. */
export const cleanSplit = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s.·•]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

const SPLIT_RE = /^[a-z']+(?:-[a-z']+){0,14}$/;

/** True when the (cleaned) split is shaped right and its letters spell the word. */
export const splitSpells = (split, word) => SPLIT_RE.test(split) && split.replace(/-/g, '') === word;

const LINE_RE = /^([\d.)\-*\s]*)(.*?)(\s*\(([^)]+)\))?\s*$/;

/**
 * The list's current split for a word, read from the raw list text, or null when the word is not in it.
 */
export function splitInList(wordsRaw, word) {
  for (const line of String(wordsRaw ?? '').split('\n')) {
    const m = line.match(LINE_RE);
    const parts = (m?.[2] || '').toLowerCase().split('-').map(s => s.trim()).filter(Boolean);
    if (parts.length && parts.join('') === word) return parts.join('-');
  }
  return null;
}

/**
 * Put a new split on the word's line, keeping its number and its spoken respelling ("(hand-sum)")
 * when the respelling still has one part per syllable; otherwise the respelling is dropped, since the
 * app would ignore it. Returns the new list text, or null when the word is not in the list.
 */
export function replaceSplitInList(wordsRaw, word, split) {
  const lines = String(wordsRaw ?? '').split('\n');
  const count = split.split('-').length;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(LINE_RE);
    const parts = (m?.[2] || '').toLowerCase().split('-').map(s => s.trim()).filter(Boolean);
    if (!parts.length || parts.join('') !== word) continue;
    const respelling = m[4] && m[4].split('-').map(s => s.trim()).filter(Boolean).length === count ? ` (${m[4].trim()})` : '';
    lines[i] = `${m[1]}${split}${respelling}`;
    return lines.join('\n');
  }
  return null;
}
