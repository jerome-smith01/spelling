import { apiFetch } from './apiService';

/** Tells the owner a word sounds wrong at normal speed ('sounds_wrong_normal') or at slow speed ('sounds_wrong_slow'). */
export const flagWord = ({ word, reason, spoken, voice }) =>
  apiFetch('/api/spelling/flags', { method: 'POST', body: { word, reason, ...(spoken ? { spoken } : {}), ...(voice ? { voice } : {}) } });
