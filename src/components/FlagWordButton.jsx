import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { flagWord } from '../services/flagApi';
import { suggestSyllables } from '../services/suggestionApi';
import { ApiError, AuthError } from '../services/apiService';
import { useSyllableFix } from '../hooks/useSyllableFix';
import { cleanSplit, splitSpells } from '../utils/syllableSplit';
import { FlagIcon } from './ActionIcons';

const REASONS = [
  { id: 'sounds_wrong_normal', label: 'Normal speed\nsounds wrong' }, // \n shows as a line break (pre-line)
  { id: 'sounds_wrong_slow', label: 'Slow speed\nsounds wrong' }
];

/** The voice the browser will most likely use, so the owner can tell voices apart. */
const voiceName = () => {
  try { return window.speechSynthesis?.getVoices?.().find(v => v.default)?.name ?? ''; } catch { return ''; }
};

/**
 * A small flag next to the audio buttons. Tap it, pick which speed sounds wrong, and the word is
 * sent to the owner's admin portal with what that voice was given: the plain word at normal speed, or
 * `spoken` (the slow respelling, e.g. "ihm-pos-suh-bul") at slow speed.
 *
 * On a list the user cannot edit (a child's list they joined with an invite code; see useSyllableFix)
 * the menu also offers "Syllables look wrong": a box with the current split to fix and send to the
 * list's owner, who accepts or dismisses it in the app (docs/architecture/08_word_flags.md).
 */
export default function FlagWordButton({ word, spoken = '' }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | sending | sent | signin | error
  const ref = useRef(null);
  const menuRef = useRef(null);
  const [top, setTop] = useState(null);
  const fix = useSyllableFix();
  const current = fix?.splitFor(word) || null;   // only on a list the user cannot edit
  const [fixing, setFixing] = useState(false);
  const [split, setSplit] = useState('');
  const [fixError, setFixError] = useState('');
  const fieldId = useId();
  const cleaned = cleanSplit(split);
  const spells = splitSpells(cleaned, word);
  const canSend = spells && cleaned !== current && status !== 'sending';

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      const inside = ref.current?.contains(e.target) || menuRef.current?.contains(e.target);
      if (e.type === 'keydown' ? e.key === 'Escape' : !inside) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  // The menu is centered across the screen, just under the flag, and moves up when the phone keyboard
  // (or the bottom of the screen) would cover it. It is portaled to <body>, so a card's transform
  // (the flip animation) cannot shift or clip it.
  const place = useCallback(() => {
    const btn = ref.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!btn || !menu) return;
    const vv = window.visualViewport;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const below = btn.bottom + 6;
    const fits = viewBottom - 8 - menu.offsetHeight;
    setTop(Math.max(viewTop + 8, Math.min(below, fits)));
  }, []);

  useLayoutEffect(() => { if (open) place(); }, [open, fixing, status, fixError, spells, place]);

  useEffect(() => {
    if (!open) return undefined;
    const vv = window.visualViewport;
    vv?.addEventListener('resize', place);
    vv?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      vv?.removeEventListener('resize', place);
      vv?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  const send = async (reason) => {
    setStatus('sending');
    try {
      await flagWord({ word, reason, spoken: reason === 'sounds_wrong_normal' ? word : spoken, voice: voiceName() });
      setStatus('sent');
      setTimeout(() => { setOpen(false); setStatus('idle'); }, 1500);
    } catch (err) {
      setStatus(err instanceof AuthError ? 'signin' : 'error');
    }
  };

  const sendFix = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setStatus('sending');
    setFixError('');
    try {
      await suggestSyllables({ listId: fix.listId, word, current, suggested: cleaned });
      setFixing(false);
      setStatus('sent');
      setTimeout(() => { setOpen(false); setStatus('idle'); }, 1500);
    } catch (err) {
      if (err instanceof AuthError) { setFixing(false); setStatus('signin'); return; }
      // The server's short reasons ("A fix for this word is already waiting.") are shown as they are
      setFixError(err instanceof ApiError && err.status < 500 && err.status !== 404 ? err.message : 'Could not send. Try again.');
      setStatus('idle');
    }
  };
  const openFix = () => { setSplit(current); setFixError(''); setFixing(true); };
  // Keys typed in the box stay in the box: Enter must not check or move on the card behind it
  const fixKeys = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') setOpen(false);
  };

  return (
    <span className="flag-wrap" ref={ref} data-tutorial={current && !fix.kid ? 'syllable-fix' : undefined}>
      <button type="button" className="flag-btn" onClick={() => { setOpen(o => !o); setStatus('idle'); setFixing(false); setTop(null); }}
        aria-label={`Report a problem with ${word}`} aria-expanded={open} title="Report a problem">
        <FlagIcon />
      </button>
      {open && createPortal(
        <div className="flag-menu" ref={menuRef} role={fixing ? 'group' : 'menu'}
          style={{ top: top ?? 0, visibility: top === null ? 'hidden' : undefined }}>
          {status === 'sent' && <p className="flag-note">Sent. Thank you!</p>}
          {status === 'signin' && <p className="flag-note">Sign in to report.</p>}
          {status === 'error' && <p className="flag-note">Could not send. Try again.</p>}
          {!fixing && (status === 'idle' || status === 'sending' || status === 'error') && REASONS.map(r => (
            <button key={r.id} type="button" role="menuitem" className="flag-option"
              disabled={status === 'sending'} onClick={() => send(r.id)}>{r.label}</button>
          ))}
          {!fixing && current && (status === 'idle' || status === 'error') && (
            <button type="button" role="menuitem" className="flag-option" onClick={openFix}>{'Syllables\nlook wrong'}</button>
          )}
          {fixing && (
            <form className="flag-fix" onSubmit={sendFix} onKeyDown={fixKeys} aria-label={`Fix the syllables of ${word}`}>
              <label htmlFor={fieldId} className="flag-note">Fix the syllables</label>
              <input id={fieldId} className="flag-fix-input" value={split} autoFocus
                autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false}
                aria-invalid={!spells} aria-describedby={`${fieldId}-hint`}
                onChange={(e) => { setSplit(e.target.value); setFixError(''); }} />
              <p id={`${fieldId}-hint`} className="flag-note" role={fixError || !spells ? 'alert' : undefined}>
                {fixError || (spells ? `Now: ${current}` : `Letters must spell ${word}`)}
              </p>
              <div className="flag-fix-actions">
                <button type="button" className="flag-option" onClick={() => setFixing(false)}>Cancel</button>
                <button type="submit" className="flag-option flag-fix-send" disabled={!canSend}
                  aria-label={`Send ${cleaned || 'this split'} to the list owner`}>Send</button>
              </div>
            </form>
          )}
        </div>,
        document.body
      )}
    </span>
  );
}
