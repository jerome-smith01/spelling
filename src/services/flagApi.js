import { apiFetch } from './apiService';

/** Tells the owner a word sounds wrong ('mispronounced') or is split wrong ('wrong_syllables'). */
export const flagWord = ({ word, reason, spoken, voice }) =>
  apiFetch('/api/spelling/flags', { method: 'POST', body: { word, reason, ...(spoken ? { spoken } : {}), ...(voice ? { voice } : {}) } });
