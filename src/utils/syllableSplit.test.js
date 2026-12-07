import { describe, it, expect } from 'vitest';
import { cleanSplit, replaceSplitInList, splitInList, splitOfWord, splitSpells } from './syllableSplit';
import { parseWordList } from './wordParser';

describe('syllableSplit', () => {
  it('reads the split of a parsed word', () => {
    expect(splitOfWord(parseWordList('han-dsome (hand-sum)')[0])).toBe('han-dsome');
  });
  it('cleans typed splits and checks they spell the word', () => {
    expect(cleanSplit(' Hand - Some ')).toBe('hand-some');
    expect(cleanSplit('hand some')).toBe('hand-some');
    expect(cleanSplit('hand·some')).toBe('hand-some');
    expect(splitSpells('hand-some', 'handsome')).toBe(true);
    expect(splitSpells('hand-sum', 'handsome')).toBe(false);
    expect(splitSpells('', 'handsome')).toBe(false);
  });
  it('finds a word in the list text', () => {
    const raw = '1. han-dsome (hand-sum)\nkit-ten\n\ncat';
    expect(splitInList(raw, 'handsome')).toBe('han-dsome');
    expect(splitInList(raw, 'cat')).toBe('cat');
    expect(splitInList(raw, 'dog')).toBeNull();
  });
  it('replaces only that line, keeping the number and a respelling that still fits', () => {
    const raw = '1. han-dsome (hand-sum)\nkit-ten';
    expect(replaceSplitInList(raw, 'handsome', 'hand-some')).toBe('1. hand-some (hand-sum)\nkit-ten');
    // One syllable more: the old respelling no longer fits and is dropped
    expect(replaceSplitInList(raw, 'handsome', 'hand-so-me')).toBe('1. hand-so-me\nkit-ten');
    expect(replaceSplitInList(raw, 'kitten', 'kitt-en')).toBe('1. han-dsome (hand-sum)\nkitt-en');
    expect(replaceSplitInList(raw, 'dog', 'd-og')).toBeNull();
    // The new text parses to the same word, so practice progress (keyed by word) stays
    expect(parseWordList(replaceSplitInList(raw, 'handsome', 'hand-some')).map(w => w.word)).toEqual(['handsome', 'kitten']);
  });
});
