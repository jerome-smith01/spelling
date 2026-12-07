import { describe, it, expect, beforeAll } from 'vitest';
import { applyPhoneticRules, buildPronunciationSyllables } from './syllablePhonetics';
import { loadPronDictionary } from './pronDictionary';

function wordFromSyllables(word, syllableStrings) {
  return {
    word,
    syllables: syllableStrings.map(s => s.split('').map(char => ({ char })))
  };
}

describe('applyPhoneticRules', () => {
  it('turns trailing y after a consonant into "ee" (puppy: py -> pee, not pie)', () => {
    expect(applyPhoneticRules('py')).toBe('pee');
  });

  it('turns -tion into shun', () => {
    expect(applyPhoneticRules('tion')).toBe('shun');
  });

  it('turns consonant+le into consonant+ul', () => {
    expect(applyPhoneticRules('ble')).toBe('bul');
  });

  it('respells a standalone "im" so TTS does not say "I\'m" (impossible)', () => {
    expect(applyPhoneticRules('im')).toBe('ihm');
    expect(applyPhoneticRules('him')).toBe('him'); // only the bare syllable changes
  });
});

describe('buildPronunciationSyllables', () => {
  it('produces "pup", "pee" for puppy via the auto-rule (no override needed)', () => {
    const word = wordFromSyllables('puppy', ['pup', 'py']);
    expect(buildPronunciationSyllables(word)).toEqual(['pup', 'pee']);
  });

  it('prefers an explicit teacher-provided override when the syllable count matches', () => {
    const word = wordFromSyllables('pretty', ['pret', 'ty']);
    word.pronunciationSyllables = ['prit', 'tee'];
    expect(buildPronunciationSyllables(word)).toEqual(['prit', 'tee']);
  });

  it('falls back to the built-in irregular word map when no override is given', () => {
    const word = wordFromSyllables('handsome', ['hand', 'some']);
    expect(buildPronunciationSyllables(word)).toEqual(['hand', 'sum']);
  });

  it('has hand-checked pronunciations for words learners flagged', () => {
    expect(buildPronunciationSyllables(wordFromSyllables('imperfect', ['im', 'per', 'fect']))).toEqual(['ihm', 'pur', 'fekt']);
    expect(buildPronunciationSyllables(wordFromSyllables('insecure', ['in', 'se', 'cure']))).toEqual(['in', 'suh', 'cure']);
    expect(buildPronunciationSyllables(wordFromSyllables('preapprove', ['pre', 'ap', 'prove']))).toEqual(['pree', 'uh', 'proov']);
  });

  it('speaks insecure at slow speed with real words, not invented spellings (flagged 2026-12-04)', () => {
    const out = buildPronunciationSyllables(wordFromSyllables('insecure', ['in', 'se', 'cure']));
    expect(out).not.toContain('ihn');   // a made-up spelling the voice has to guess at
    expect(out).not.toContain('kyoor');
    expect(out[1]).not.toBe('se');      // the original problem: a bare "se" is read as "see"
  });
});

describe('pronunciation dictionary layer', () => {
  beforeAll(() => loadPronDictionary());

  it('respells impossible from dictionary sounds', () => {
    const word = wordFromSyllables('impossible', ['im', 'pos', 'si', 'ble']);
    const out = buildPronunciationSyllables(word);
    expect(out).toHaveLength(4);
    expect(out[0]).toBe('ihm');   // "im" stays an "ih" sound, never "I'm"
    expect(out[3]).toBe('bul');
  });

  it('respells the schwa and long-vowel syllables of about and people', () => {
    expect(buildPronunciationSyllables(wordFromSyllables('about', ['a', 'bout']))[0]).toBe('uh');
    expect(buildPronunciationSyllables(wordFromSyllables('people', ['peo', 'ple']))).toEqual(['pee', 'pul']);
  });

  it('speaks the real words "cure" and "pure" instead of kyoor / pyoor (secure, obscure, impure)', () => {
    expect(buildPronunciationSyllables(wordFromSyllables('cure', ['cure']))).toEqual(['cure']);
    expect(buildPronunciationSyllables(wordFromSyllables('pure', ['pure']))).toEqual(['pure']);
    expect(buildPronunciationSyllables(wordFromSyllables('secure', ['se', 'cure']))[1]).toBe('cure');
    expect(buildPronunciationSyllables(wordFromSyllables('obscure', ['ob', 'scure']))[1]).toBe('scure');
    expect(buildPronunciationSyllables(wordFromSyllables('impure', ['im', 'pure']))).toEqual(['ihm', 'pure']);
    expect(buildPronunciationSyllables(wordFromSyllables('curtain', ['cur', 'tain']))[0]).toBe('cur'); // ur as in turn is unchanged
  });

  it('leaves words the dictionary does not need to fix, and misaligned splits, to the old rules', () => {
    expect(buildPronunciationSyllables(wordFromSyllables('puppy', ['pup', 'py']))).toEqual(['pup', 'pee']);
    expect(buildPronunciationSyllables(wordFromSyllables('possible', ['po', 'ssi', 'ble', 'x']))).toHaveLength(4);
  });
});
