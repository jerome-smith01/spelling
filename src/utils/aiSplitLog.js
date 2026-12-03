/**
 * Remembers which words the AI split into syllables (and how), on this device.
 * Two uses: the flag button only shows for these words, and when the user later saves
 * different hyphens we report the before/after to the owner so patterns can be learned.
 */
const KEY = 'spelling_tutor_ai_splits_v1';
const MAX = 500;

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
};
const write = (map) => { try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* storage full or blocked */ } };

/** Keep { word: 'syl-la-ble' } entries the AI produced (null / unsplit answers are ignored). */
export function recordAiSplits(splits) {
  const map = read();
  for (const [w, s] of Object.entries(splits || {})) {
    if (typeof s === 'string' && s.includes('-') && s.replace(/-/g, '') === w) map[w] = s;
  }
  const keys = Object.keys(map);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete map[k];
  write(map);
}

export const getAiSplit = (word) => read()[String(word || '').toLowerCase()] ?? null;
export const hasAiSplit = (word) => getAiSplit(word) !== null;
export const forgetAiSplit = (word) => { const m = read(); delete m[String(word).toLowerCase()]; write(m); };

/**
 * Compare what the AI gave with the hyphens the user saved. `words` is parseWordList output.
 * Changed words are reported once and then forgotten; unchanged ones stay (the flag stays too).
 * `send` is injected so this stays easy to test. Returns the corrections found.
 */
export async function reportSplitCorrections(words, send) {
  const map = read();
  const found = [];
  for (const w of words || []) {
    const before = map[w.word];
    if (!before) continue;
    const after = w.syllables.map(s => s.map(l => l.char).join('')).join('-');
    if (after !== before) found.push({ word: w.word, before, after });
  }
  for (const c of found) {
    try { await send(c); forgetAiSplit(c.word); } catch { /* offline: stays logged, retried on next save */ }
  }
  return found;
}
