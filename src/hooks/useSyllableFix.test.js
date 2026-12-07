import { describe, it, expect } from 'vitest';
import { syllableFixFor } from './useSyllableFix';
import { parseWordList } from '../utils/wordParser';

const base = { readOnly: true, kidMode: false, isLoggedIn: true, activeLearner: { kind: 'managed' }, words: parseWordList('han-dsome\nkit-ten'), listId: 'L1' };

describe('syllableFixFor', () => {
  it('offers the fix to a signed-in grown-up practicing a child\'s list they cannot edit', () => {
    const fix = syllableFixFor(base);
    expect(fix.listId).toBe('L1');
    expect(fix.splitFor('handsome')).toBe('han-dsome');
    expect(fix.splitFor('dog')).toBeNull();
  });
  it('is on in kid mode too (Practice as), without the onboarding tip', () => {
    const fix = syllableFixFor({ ...base, kidMode: true });
    expect(fix.splitFor('kitten')).toBe('kit-ten');
    expect(fix.kid).toBe(true);
    expect(syllableFixFor(base).kid).toBe(false);
  });
  it('is off on their own list, signed out, or practicing as themselves', () => {
    expect(syllableFixFor({ ...base, readOnly: false })).toBeNull();
    expect(syllableFixFor({ ...base, isLoggedIn: false })).toBeNull();
    expect(syllableFixFor({ ...base, activeLearner: null })).toBeNull();
    expect(syllableFixFor({ ...base, activeLearner: { kind: 'self' } })).toBeNull();
  });
});
