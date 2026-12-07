import { apiFetch } from './apiService';

/**
 * A grown-up practicing a child's list they cannot edit suggests a better split for one word.
 * Sent for the active learner (the child the list is assigned to).
 */
export const suggestSyllables = ({ listId, word, current, suggested }) =>
  apiFetch('/api/spelling/syllable-suggestions', { method: 'POST', body: { list_id: listId, word, current, suggested } });

/** Open suggestions for the lists this account owns: [{ id, list_id, list_name, word, current_split, suggested_split, list_split, sender, created_at }] */
export const getSuggestionInbox = () => apiFetch('/api/spelling/list-suggestions');

/** The owner closes a suggestion: 'accepted' (after saving the split into the list) or 'dismissed'. */
export const decideSuggestion = (id, decision) =>
  apiFetch(`/api/spelling/list-suggestions/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision } });
