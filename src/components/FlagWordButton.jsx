import React, { useEffect, useRef, useState } from 'react';
import { flagWord } from '../services/flagApi';
import { AuthError } from '../services/apiService';
import { FlagIcon } from './ActionIcons';
import { hasAiSplit } from '../utils/aiSplitLog';

const REASONS = [
  { id: 'mispronounced', label: 'Mispronounced' },
  { id: 'wrong_syllables', label: 'Wrong syllables' }
];

/** The voice the browser will most likely use, so the owner can tell voices apart. */
const voiceName = () => {
  try { return window.speechSynthesis?.getVoices?.().find(v => v.default)?.name ?? ''; } catch { return ''; }
};

/**
 * A small flag next to the audio buttons. Tap it, pick what is wrong, and the word is sent
 * to the owner's admin portal. Shown only for words the AI split into syllables. `spoken` is what the slow voice was given (e.g. "ihm-pos-suh-bul").
 */
export default function FlagWordButton({ word, spoken = '' }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | sending | sent | signin | error
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const send = async (reason) => {
    setStatus('sending');
    try {
      await flagWord({ word, reason, spoken, voice: voiceName() });
      setStatus('sent');
      setTimeout(() => { setOpen(false); setStatus('idle'); }, 1500);
    } catch (err) {
      setStatus(err instanceof AuthError ? 'signin' : 'error');
    }
  };

  // Only words whose syllables the AI generated can be flagged
  if (!hasAiSplit(word)) return null;

  return (
    <span className="flag-wrap" ref={ref}>
      <button type="button" className="flag-btn" onClick={() => { setOpen(o => !o); setStatus('idle'); }}
        aria-label={`Report a problem with ${word}`} aria-expanded={open} title="Report a problem">
        <FlagIcon />
      </button>
      {open && (
        <div className="flag-menu" role="menu">
          {status === 'sent' && <p className="flag-note">Sent. Thank you!</p>}
          {status === 'signin' && <p className="flag-note">Sign in to report.</p>}
          {status === 'error' && <p className="flag-note">Could not send. Try again.</p>}
          {(status === 'idle' || status === 'sending' || status === 'error') && REASONS.map(r => (
            <button key={r.id} type="button" role="menuitem" className="flag-option"
              disabled={status === 'sending'} onClick={() => send(r.id)}>{r.label}</button>
          ))}
        </div>
      )}
    </span>
  );
}
