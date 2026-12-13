import { apiFetch } from './apiService';

/** Tells the owner a word sounds wrong at normal speed ('sounds_wrong_normal') or at slow speed ('sounds_wrong_slow'). */
export const flagWord = ({ word, reason, spoken, voice }) =>
  apiFetch('/api/spelling/flags', { method: 'POST', body: { word, reason, ...(spoken ? { spoken } : {}), ...(voice ? { voice } : {}) } });

/** The AI split a word one way and the user saved it another: sends the before and after for the owner to confirm. */
export const reportSyllableCorrection = ({ word, before, after }) =>
  apiFetch('/api/spelling/syllable-corrections', { method: 'POST', body: { word, before, after } });
