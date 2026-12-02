/**
 * Pronunciation dictionary lookup (CMU Pronouncing Dictionary, irregular words only).
 * The data is a separate lazy chunk (~0.5 MB gzipped) so it never slows first load;
 * until it arrives, lookups return null and the older phonetic rules still apply.
 * Regenerate the data with `node tools/buildPronData.mjs`.
 */
let table = null;
let loading = null;

/** Starts (once) loading the data; resolves when lookups work. Safe to call repeatedly. */
export function loadPronDictionary() {
  if (!loading) {
    loading = import('./pronData.js')
      .then(({ PRON_DATA, PRON_SOUNDS, PRON_CODES }) => {
        const map = new Map();
        for (const line of PRON_DATA.split('\n')) {
          const space = line.indexOf(' ');
          if (space > 0) map.set(line.slice(0, space), line.slice(space + 1));
        }
        table = { map, decode: code => PRON_SOUNDS[PRON_CODES.indexOf(code)] };
      })
      .catch(() => { loading = null; }); // offline/failed: retry on a later call, rules keep working
  }
  return loading;
}

/** 'possible' -> ['P','AA','S','AH','B','AH','L'], or null (unknown, regular, or not loaded yet). */
export function lookupSounds(word) {
  if (!table) { loadPronDictionary(); return null; }
  const codes = table.map.get(String(word || '').toLowerCase());
  return codes ? [...codes].map(table.decode) : null;
}
