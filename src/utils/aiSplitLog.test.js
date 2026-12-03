// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { recordAiSplits, hasAiSplit, getAiSplit, reportSplitCorrections } from './aiSplitLog';
import { parseWordList } from './wordParser';

describe('aiSplitLog', () => {
  beforeEach(() => localStorage.clear());

  it('remembers AI splits and ignores bad ones', () => {
    recordAiSplits({ kitten: 'kit-ten', cat: null, dog: 'do-x' });
    expect(hasAiSplit('Kitten')).toBe(true);
    expect(getAiSplit('kitten')).toBe('kit-ten');
    expect(hasAiSplit('cat')).toBe(false);
    expect(hasAiSplit('dog')).toBe(false);
  });

  it('reports only words whose hyphens changed, once, with before and after', async () => {
    recordAiSplits({ kitten: 'kit-ten', puppy: 'pup-py' });
    const send = vi.fn().mockResolvedValue({});
    const found = await reportSplitCorrections(parseWordList('ki-tten\npup-py'), send);
    expect(found).toEqual([{ word: 'kitten', before: 'kit-ten', after: 'ki-tten' }]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(hasAiSplit('kitten')).toBe(false); // reported: forgotten
    expect(hasAiSplit('puppy')).toBe(true);   // unchanged: kept
    await reportSplitCorrections(parseWordList('ki-tten'), send);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps a correction to retry when sending fails', async () => {
    recordAiSplits({ kitten: 'kit-ten' });
    await reportSplitCorrections(parseWordList('ki-tten'), vi.fn().mockRejectedValue(new Error('offline')));
    expect(hasAiSplit('kitten')).toBe(true);
  });
});
