/**
 * Pronunciation-dictionary respelling (pure logic, no data).
 *
 * Turns a word's dictionary sounds (CMUdict ARPAbet, e.g. possible =
 * P AA S AH B AH L) into one TTS-friendly respelling per *spelling* syllable
 * (pos-si-ble -> pahs, suh, bul). Only syllables whose spelling does NOT already
 * predict their sounds are respelled; regular ones are left to the old rules.
 *
 * All tunable "how should this sound be written for the voice" choices live in
 * the tables below, so a mispronounced sound is a one-line fix.
 */

const VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);

/** 'IH2' -> 'IH' (stress is not needed for respelling). */
export function parsePhonemes(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).map(p => p.replace(/\d$/, ''));
}

// ── Sounds -> respelling ───────────────────────────────────────────────────────
const CONSONANT_RESPELL = {
  B: 'b', CH: 'ch', D: 'd', DH: 'th', F: 'f', G: 'g', HH: 'h', JH: 'j', K: 'k', L: 'l', M: 'm',
  N: 'n', NG: 'ng', P: 'p', R: 'r', S: 's', SH: 'sh', T: 't', TH: 'th', V: 'v', W: 'w', Y: 'y',
  Z: 'z', ZH: 'zh'
};

// [open syllable (nothing after the vowel), closed syllable]
const VOWEL_RESPELL = {
  AA: ['ah', 'ah'], AE: ['aa', 'a'], AH: ['uh', 'u'], AO: ['aw', 'aw'], AW: ['ow', 'ow'],
  AY: ['ie', 'igh'], EH: ['eh', 'e'], ER: ['ur', 'ur'], EY: ['ay', 'ay'], IH: ['ih', 'ih'],
  IY: ['ee', 'ee'], OW: ['oh', 'oh'], OY: ['oy', 'oy'], UH: ['oo', 'oo'], UW: ['oo', 'oo']
};

/** One syllable's sounds (onset + vowel + coda) -> the text the voice should read. */
export function respellSyllable(sounds) {
  const v = sounds.findIndex(p => VOWELS.has(p));
  if (v === -1) return sounds.map(p => CONSONANT_RESPELL[p] || '').join('');
  const onset = sounds.slice(0, v).map(p => CONSONANT_RESPELL[p] || '').join('');
  const coda = sounds.slice(v + 1).map(p => CONSONANT_RESPELL[p] || '').join('');
  const vowel = VOWEL_RESPELL[sounds[v]][coda ? 1 : 0];
  // A lone vowel sound with no consonants at all reads best as a plain "eye"
  return (!onset && !coda && sounds[v] === 'AY') ? 'eye' : onset + vowel + coda;
}

// ── Spelling -> expected sounds (to tell regular syllables from irregular ones) ──
const C = (...opts) => opts.map(o => o.split(' '));
const CONSONANT_SOUNDS = {
  b: C('B'), c: C('K', 'S'), d: C('D'), f: C('F'), g: C('G', 'JH'), h: C('HH'), j: C('JH'), k: C('K'),
  l: C('L'), m: C('M'), n: C('N'), p: C('P'), q: C('K'), r: C('R'), s: C('S', 'Z'), t: C('T'),
  v: C('V'), w: C('W'), x: C('K S', 'Z'), y: C('Y'), z: C('Z'),
  ch: C('CH', 'K', 'SH'), sh: C('SH'), th: C('TH', 'DH'), ph: C('F'), ck: C('K'), ng: C('NG', 'NG G'),
  wh: C('W', 'HH'), kn: C('N'), wr: C('R'), qu: C('K W'), tch: C('CH'), dge: C('JH'), gh: C('G', 'F', '')
};
const SHORT = { a: C('AE'), e: C('EH'), i: C('IH'), o: C('AA'), u: C('AH'), y: C('IH') };
const LONG = { a: C('EY'), e: C('IY'), i: C('AY'), o: C('OW'), u: C('UW', 'Y UW'), y: C('AY', 'IY') };
const VOWEL_TEAMS = {
  ai: C('EY'), ay: C('EY'), ee: C('IY'), ea: C('IY', 'EH'), oa: C('OW'), ow: C('OW', 'AW'),
  oo: C('UW', 'UH'), ou: C('AW', 'AH', 'UW'), oi: C('OY'), oy: C('OY'), au: C('AO'), aw: C('AO'),
  ew: C('UW'), ie: C('IY', 'AY'), ei: C('EY', 'IY'), ey: C('EY', 'IY'), ue: C('UW'), igh: C('AY'),
  er: C('ER'), ir: C('ER'), ur: C('ER'), ar: C('AA R'), or: C('AO R'), al: C('AO L', 'AE L')
};

const isVowelLetter = ch => 'aeiouy'.includes(ch);

/** Splits one syllable's spelling into graphemes, each with the sound options it may make. */
function graphemeOptions(spelling) {
  const s = spelling.toLowerCase();
  const magicE = /[aeiouy][^aeiouy]+e$/.test(s) && !/[^aeiouy]le$/.test(s);
  const open = /[aeiouy]$/.test(s);
  const out = [];
  for (let i = 0; i < s.length;) {
    let hit = null;
    for (const len of [3, 2]) {
      const g = s.slice(i, i + len);
      if (g.length === len && (VOWEL_TEAMS[g] || CONSONANT_SOUNDS[g])) { hit = g; break; }
    }
    if (hit) {
      // "cure" and "pure" (se-cure, ob-scure, im-pure) say /yoor/. Count that as regular so the
      // real word is spoken: voices read "cure" right but guessed at the respelling "kyoor".
      if (hit === 'ur' && 'cp'.includes(s[i - 1])) out.push([...VOWEL_TEAMS.ur, ...C('Y UH R', 'Y UW R')]);
      else out.push(VOWEL_TEAMS[hit] || CONSONANT_SOUNDS[hit]);
      i += hit.length;
      continue;
    }
    const ch = s[i];
    if (ch === s[i + 1] && !isVowelLetter(ch)) i++; // doubled consonant (ss, tt) is one sound
    if (isVowelLetter(ch) && !(ch === 'y' && i === 0)) {
      const isFinalE = ch === 'e' && i === s.length - 1 && i > 0;
      if (isFinalE) { out.push(C('', 'EH', 'AH', 'IY')); i++; continue; } // silent e, or the e of -ble/-ten
      const opts = [...SHORT[ch]];
      if (magicE || open || ch === 'y') opts.push(...LONG[ch]);
      out.push(opts);
    } else {
      out.push(CONSONANT_SOUNDS[ch] || C(''));
    }
    i++;
  }
  return out;
}

/** True when plain spelling rules already predict exactly these sounds. */
export function spellingPredicts(spelling, sounds) {
  const graphemes = graphemeOptions(spelling);
  const go = (gi, pi) => {
    if (gi === graphemes.length) return pi === sounds.length;
    for (const opt of graphemes[gi]) {
      const need = opt.filter(Boolean);
      if (need.every((p, k) => sounds[pi + k] === p) && go(gi + 1, pi + need.length)) return true;
    }
    return false;
  };
  return go(0, 0);
}

// ── Cutting a word's sounds into the teacher's spelling syllables ──────────────
function consonantGraphemeCount(letters) {
  return graphemeOptions(letters.replace(/[aeiouy]/g, '')).length;
}

/**
 * Cuts the sounds into one group per spelling syllable, or null when the dictionary's
 * syllable count differs from the spelling's. Consonants between two vowels are shared
 * out the way the spelling does it (im-pos: "m" ends im, "p" starts pos).
 */
export function splitSoundsBySpelling(sounds, syllables) {
  const vowelAt = sounds.reduce((acc, p, i) => (VOWELS.has(p) ? [...acc, i] : acc), []);
  if (vowelAt.length !== syllables.length || vowelAt.length === 0) return null;
  const groups = syllables.map(() => []);
  groups[0].push(...sounds.slice(0, vowelAt[0]));
  vowelAt.forEach((at, k) => groups[k].push(sounds[at]));
  groups.at(-1).push(...sounds.slice(vowelAt.at(-1) + 1));
  for (let k = 0; k < vowelAt.length - 1; k++) {
    const cluster = sounds.slice(vowelAt[k] + 1, vowelAt[k + 1]);
    if (!cluster.length) continue;
    // The consonants that end this syllable's spelling, ignoring a silent final e (eve-, ice-)
    // and the r of an r-coloured vowel (thir- = ER), which is part of the vowel sound.
    let coda = syllables[k].toLowerCase().replace(/(?<=[aeiouy][^aeiouy]+)e$/, '').match(/[^aeiouy]*$/)[0];
    if (sounds[vowelAt[k]] === 'ER' && coda.startsWith('r')) coda = coda.slice(1);
    const onset = syllables[k + 1].toLowerCase().match(/^[^aeiouy]*/)[0];
    if (cluster.length === 1 && coda && coda.at(-1) === onset[0]) {
      groups[k].push(cluster[0]); // doubled letters (pos-si): both syllables say the sound
      groups[k + 1].unshift(cluster[0]);
      continue;
    }
    const codaCount = !coda ? 0 : !onset ? cluster.length : Math.min(consonantGraphemeCount(coda), cluster.length);
    groups[k].push(...cluster.slice(0, codaCount));
    groups[k + 1].unshift(...cluster.slice(codaCount));
  }
  return groups;
}

/**
 * Per-syllable respellings for a word: a string for each irregular syllable, null for
 * each syllable the spelling already gets right. Null overall when it can't be aligned.
 * @param {string[]} syllables spelling syllables, e.g. ['im','pos','si','ble']
 * @param {string[]} sounds dictionary sounds without stress, e.g. ['IH','M',...]
 */
export function respellIrregularSyllables(syllables, sounds) {
  const groups = splitSoundsBySpelling(sounds, syllables);
  if (!groups) return null;
  return groups.map((g, k) => (spellingPredicts(syllables[k], g) ? null : respellSyllable(g)));
}
