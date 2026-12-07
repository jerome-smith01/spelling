import React, { useEffect, useId, useState } from 'react';
import Modal from './Modal';
import { CheckIcon, CloseIcon } from './ActionIcons';
import { useAuth } from '../hooks/useAuth';
import { useLearner } from '../hooks/useLearner';
import { useLists } from '../hooks/useLists';
import { decideSuggestion, getSuggestionInbox } from '../services/suggestionApi';
import { cleanSplit, replaceSplitInList, splitInList, splitSpells } from '../utils/syllableSplit';

const PencilIcon = ({ size = '1.2em' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);

/** "2026-12-07 12:46:21" (UTC) -> "5 min ago" / "3 h ago" / "2 days ago". */
export function timeAgo(created, now = Date.now()) {
  const t = Date.parse(String(created ?? '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(created ?? '') ? '' : 'Z'));
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** "Jerome suggested 2 syllable fixes", or "3 syllable fixes suggested" when several people sent them. */
export function bannerText(items) {
  const n = items.length;
  const fixes = `${n} syllable fix${n === 1 ? '' : 'es'}`;
  const senders = [...new Set(items.map(i => i.sender))];
  return senders.length === 1 ? `${senders[0]} suggested ${fixes}` : `${fixes} suggested`;
}

/**
 * The list owner's side of syllable fix suggestions (docs/architecture/08_word_flags.md): a banner on
 * the decks screen when someone who cannot edit one of their lists suggested a better split, and a
 * review dialog with one card per word. Accept saves the split into the owner's list (local-first, so
 * it syncs like any edit, and the sender gets it on their next list load); Edit adjusts it first;
 * Dismiss closes it. A card is stale when the word changed since it was suggested. Never shown to a
 * child in kid mode.
 */
export default function SyllableSuggestions() {
  const { isLoggedIn } = useAuth();
  const { kidMode } = useLearner();
  const { lists, saveWords, ready } = useLists();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isLoggedIn || kidMode) return undefined;
    let cancelled = false;
    getSuggestionInbox()
      .then(rows => { if (!cancelled) setItems(Array.isArray(rows) ? rows : []); })
      .catch(() => { /* offline or not deployed yet: nothing to show */ });
    return () => { cancelled = true; };
  }, [isLoggedIn, kidMode]);

  if (!isLoggedIn || kidMode || items.length === 0) return null;
  const remove = (id) => setItems(list => {
    const next = list.filter(i => i.id !== id);
    if (next.length === 0) setOpen(false);
    return next;
  });

  return (
    <>
      <div className="suggest-banner" role="status" data-tutorial="syllable-suggestions">
        <span className="suggest-banner-text">{bannerText(items)}</span>
        <button type="button" className="btn-verify suggest-btn" onClick={() => setOpen(true)}
          aria-label={`Review ${items.length} syllable fix${items.length === 1 ? '' : 'es'}`}>
          <CheckIcon size="1.1em" /> Review
        </button>
      </div>
      {open && (
        <Modal title="Syllable fixes" onClose={() => setOpen(false)}>
          <ul className="suggest-cards" aria-label="Suggested syllable fixes">
            {items.map(item => (
              <SuggestionCard key={item.id} item={item} ready={ready}
                list={lists.find(l => l.id === item.list_id) || null}
                saveWords={saveWords} onDone={() => remove(item.id)} />
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function SuggestionCard({ item, list, ready, saveWords, onDone }) {
  const [editing, setEditing] = useState(false);
  const [split, setSplit] = useState(item.suggested_split);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fieldId = useId();
  const localSplit = list ? splitInList(list.wordsRaw, item.word) : null;
  // The word changed (or is gone) since it was suggested: nothing to apply, only Dismiss
  const stale = ready && localSplit !== item.current_split;
  const cleaned = cleanSplit(split);
  const spells = splitSpells(cleaned, item.word);

  const decide = async (decision, newSplit) => {
    setBusy(true);
    setError('');
    try {
      await decideSuggestion(item.id, decision);
      if (decision === 'accepted') {
        const next = replaceSplitInList(list.wordsRaw, item.word, newSplit);
        if (next !== null) saveWords(list.id, next);
      }
      onDone();
    } catch {
      setError('Could not reach the server. Try again.');
      setBusy(false);
    }
  };

  return (
    <li className="suggest-card" aria-label={`${item.word}, from ${item.sender}`}>
      <div className="suggest-head">
        <strong className="suggest-word">{item.word}</strong>
        <span className="suggest-meta">{item.list_name}</span>
      </div>
      <dl className="suggest-splits">
        <div><dt>Now</dt><dd>{localSplit ?? item.current_split}</dd></div>
        <div><dt>Suggested</dt><dd className="suggest-new">{item.suggested_split}</dd></div>
      </dl>
      <p className="suggest-meta">From {item.sender} · {timeAgo(item.created_at)}</p>
      {stale && <p className="suggest-note" role="note">This word changed since.</p>}
      {error && <p className="suggest-note" role="alert">{error}</p>}
      {editing && !stale ? (
        <form className="suggest-edit" onSubmit={(e) => { e.preventDefault(); if (spells && !busy) decide('accepted', cleaned); }}>
          <label htmlFor={fieldId} className="suggest-meta">Syllables</label>
          <input id={fieldId} className="flag-fix-input" value={split} autoFocus
            autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false}
            aria-invalid={!spells} aria-describedby={`${fieldId}-hint`}
            onChange={(e) => setSplit(e.target.value)} />
          {!spells && <p id={`${fieldId}-hint`} className="suggest-note" role="alert">Letters must spell {item.word}</p>}
          <div className="suggest-actions">
            <button type="button" className="btn-secondary-sm suggest-btn" onClick={() => setEditing(false)}>
              <CloseIcon size="1.1em" /> Cancel
            </button>
            <button type="submit" className="btn-verify suggest-btn" disabled={!spells || busy}
              aria-label={`Save ${cleaned || 'this split'} for ${item.word}`}>
              <CheckIcon size="1.1em" /> Save
            </button>
          </div>
        </form>
      ) : (
        <div className="suggest-actions">
          {!stale && (
            <>
              <button type="button" className="btn-verify suggest-btn" disabled={busy || !ready}
                onClick={() => decide('accepted', item.suggested_split)}
                aria-label={`Accept ${item.suggested_split} for ${item.word}`}>
                <CheckIcon size="1.1em" /> Accept
              </button>
              <button type="button" className="btn-secondary-sm suggest-btn" disabled={busy || !ready}
                onClick={() => setEditing(true)} aria-label={`Edit the split for ${item.word}`}>
                <PencilIcon /> Edit
              </button>
            </>
          )}
          <button type="button" className="btn-secondary-sm suggest-btn" disabled={busy}
            onClick={() => decide('dismissed')} aria-label={`Dismiss the fix for ${item.word}`}>
            <CloseIcon size="1.1em" /> Dismiss
          </button>
        </div>
      )}
    </li>
  );
}
