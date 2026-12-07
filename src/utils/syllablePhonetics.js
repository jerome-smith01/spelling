/**
 * Syllable Phonetics Engine
 *
 * Transforms individual syllable fragments into more accurate TTS-friendly
 * pronunciations. The Web Speech API pronounces isolated fragments as
 * standalone English words, which causes errors like:
 *   "ty"  → sounds like "tuh"  (should be "tee")
 *   "tion" → sounds like "tee-on" (should be "shun")
 *   "ble" → sounds like "bluh" (should be "bul")
 *
 * Two layers of correction:
 *   1. Auto-rules: applied silently to every word's syllables.
 *   2. Phonetic override: teacher-provided in word list as `pret-ty (prit-tee)`.
 *      When present, overrides auto-rules for that specific word.
 */

import { lookupSounds } from './pronDictionary';
import { respellIrregularSyllables } from './phonemeRespell';

/**
 * Auto-phonetic rules applied to individual syllable fragments.
 * Rules are tested in order; first match wins for each syllable.
 * All patterns are case-insensitive; replacement is lowercase.
 */
const PHONETIC_RULES = [
  // Trailing '-tion' → 'shun'  (na-tion, ac-tion, na-tion-al)
  { pattern: /tion$/i, replacement: 'shun' },

  // Trailing '-ssion' or '-sion' → 'shun'  (pas-sion, mis-sion)
  // Note: vision/zhun handled by override since auto-rule would be wrong
  { pattern: /ssion$/i, replacement: 'shun' },
  { pattern: /sion$/i,  replacement: 'shun' },

  // Trailing 'y' after one or more consonants → 'ee'
  // Covers: ty→tee, py→pee, ny→nee, ly→lee, ry→ree, dy→dee, etc.
  // e.g.  "ty" → "tee"   "py" → "pee"   "ly" → "lee"
  { pattern: /([bcdfghjklmnpqrstvwxz]+)y$/i, replacement: '$1ee' },

  // Standalone syllable that is exactly 'y' → 'ee'  (e.g. y as prefix split)
  { pattern: /^y$/i, replacement: 'ee' },

  // Standalone 'im' (im-pos-si-ble, im-por-tant) → 'ihm'. TTS reads "im" as the
  // contraction "I'm" ("eye-m"); the respelling forces the short-i prefix sound.
  { pattern: /^im$/i, replacement: 'ihm' },

  // Consonant + 'le' as a trailing syllable → consonant + 'ul'
  // e.g. "ble"→"bul", "tle"→"tul", "gle"→"gul", "kle"→"kul"
  { pattern: /([bcdfghjklmnpqrstvwxz])le$/i, replacement: '$1ul' },

  // Trailing '-er' → 'ur'  (lov-er, teach-er, sis-ter)
  // Only when preceded by a letter (avoids transforming standalone 'er')
  { pattern: /([a-z])er$/i, replacement: '$1ur' },

  // Trailing '-some' → 'sum'  (hand-some, awe-some, tire-some)
  { pattern: /some$/i, replacement: 'sum' },
];

/**
 * Apply phonetic correction rules to a single syllable text fragment.
 * Returns the TTS-friendly pronunciation string.
 * @param {string} syllableText - Raw syllable text (e.g. "ty", "tion")
 * @returns {string} Corrected pronunciation text (e.g. "tee", "shun")
 */
export function applyPhoneticRules(syllableText) {
  if (!syllableText) return syllableText;
  let result = syllableText.toLowerCase();
  for (const { pattern, replacement } of PHONETIC_RULES) {
    if (pattern.test(result)) {
      result = result.replace(pattern, replacement);
      break; // Only one rule per syllable — prevents double-transforms
    }
  }
  return result;
}

/**
 * Known irregular word syllable mappings where standard auto-rules or browser TTS
 * fail (e.g. 'pretty' -> ['prit', 'tee']).
 */
const IRREGULAR_WORD_MAP = {
  pretty: ['prit', 'tee'],
  handsome: ['hand', 'sum'],
  busy: ['biz', 'ee'],
  business: ['biz', 'nes'],
  women: ['wim', 'in'],
  sugar: ['shoog', 'ur'],
  water: ['wah', 'tur'],
  people: ['pee', 'pul'],
  avoid: ['uh', 'voyd'],
  // Flagged by learners (2026-12): 'se' was read "see", 'a-pprove' lost its double p, 'fihkt' was read oddly.
  imperfect: ['ihm', 'pur', 'fekt'],
  // Flagged again 2026-12-04 at slow speed: the invented 'ihn' and 'kyoor' were guessed at by the voice.
  // Real words ('in', 'cure') and the 'suh' the dictionary layer already uses are read reliably.
  insecure: ['in', 'suh', 'cure'],
  preapprove: ['pree', 'uh', 'proov']
};

/**
 * Build the array of strings to speak for each syllable of a word.
 * Priority:
 *   1. word.pronunciationSyllables (teacher-provided override, e.g. ["prit", "tee"])
 *   2. Built-in irregular dictionary for well-known phonetic anomalies
 *   3. Pronunciation dictionary (CMUdict): syllables whose spelling doesn't predict
 *      their sounds are respelled from the dictionary (e.g. pos-si-ble -> pahs, suh, bul)
 *   4. Auto-phonetic rules applied to each spelling syllable
 *
 * @param {object} word - A parsed word object from useWordList
 * @returns {string[]} Array of pronunciation strings, one per syllable
 */
export function buildPronunciationSyllables(word) {
  const syllableCount = word.syllables.length;

  // Layer 1: Use explicit teacher override if present and syllable count matches
  if (
    word.pronunciationSyllables &&
    word.pronunciationSyllables.length === syllableCount
  ) {
    return word.pronunciationSyllables;
  }

  // Layer 2: Built-in irregular word dictionary
  const normalizedWord = (word.word || '').toLowerCase();
  if (
    IRREGULAR_WORD_MAP[normalizedWord] &&
    IRREGULAR_WORD_MAP[normalizedWord].length === syllableCount
  ) {
    return IRREGULAR_WORD_MAP[normalizedWord];
  }

  const spellings = word.syllables.map(letters => letters.map(item => item.char).join(''));

  // Layer 3: dictionary respelling for the syllables the spelling doesn't predict
  const sounds = lookupSounds(normalizedWord);
  const fromDictionary = sounds ? respellIrregularSyllables(spellings, sounds) : null;

  // Layer 4: auto-apply phonetic rules to every other syllable
  return spellings.map((text, i) => fromDictionary?.[i] ?? applyPhoneticRules(text));
}
