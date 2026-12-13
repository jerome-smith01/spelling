import React, { useEffect, useRef, useState } from 'react';
import { buildPronunciationSyllables } from '../utils/syllablePhonetics';
import FlagWordButton from './FlagWordButton';
import AutoplayToggle from './AutoplayToggle';
import { ChevronLeftIcon, ChevronRightIcon, TaskAltIcon } from './ActionIcons';
import { PlayIcon, SlowPlayIcon, BothSpeedIcon } from './AudioIcons';

/**
 * Smart-hiding level 1: the lesson's letters are blank and the student picks
 * which group fills each blank (choices = the list's own focus groups only).
 * Graded like a hidden-letter attempt; `typed` is the chosen group's letter at
 * each position so friction and pattern stats keep working.
 */
export default function ChoicePicker({
  word, targets, groups = [], onSpeak, onSpeakSyllables, onSpeakBoth, autoPlay, onAutoPlayChange, onBack, onSkip, canBack = false, activePlayback, onAttempts, onResult, autoFocus = false, defaultSpeed
}) {
  const [picks, setPicks] = useState({}); // target index -> chosen group
  // One blank's choices show at a time (two near-identical rows read as one keyboard).
  const [active, setActive] = useState(0);
  const focusRowRef = useRef(false);
  const firstRef = useRef(null);
  const articleRef = useRef(null);
  const speakingNormal = activePlayback?.wordId === word.id && !activePlayback?.isSlow;
  const speakingSlow = activePlayback?.wordId === word.id && activePlayback?.isSlow;

  useEffect(() => {
    if (autoFocus) firstRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // After a pick moves on to the next blank, put focus on that blank's first choice.
  useEffect(() => {
    if (!focusRowRef.current) return;
    focusRowRef.current = false;
    firstRef.current?.focus({ preventScroll: true });
  }, [active]);

  const owner = new Map(); // letter index -> target index
  targets.forEach((t, ti) => { for (let i = t.start; i < t.end; i++) owner.set(i, ti); });
  const allPicked = targets.every((_, ti) => picks[ti]);

  const pick = (ti, g) => {
    const next = { ...picks, [ti]: g };
    setPicks(next);
    // Move on to the next open blank (or to Check when every blank is filled), so the
    // student never has to hunt for where to go next.
    const order = targets.map((_, i) => (ti + 1 + i) % targets.length);
    const open = order.find(i => !next[i]);
    if (open !== undefined) { focusRowRef.current = true; setActive(open); }
    else setTimeout(() => articleRef.current?.querySelector('.btn-check')?.focus({ preventScroll: true }), 0); // after Check enables
  };

  const goTo = (ti) => { focusRowRef.current = true; setActive(ti); };

  // Typing a letter picks it in the blank being filled.
  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
    const row = articleRef.current?.querySelector('.choice-row');
    const btn = [...(row?.querySelectorAll('button') ?? [])].find(b => b.textContent.toLowerCase() === e.key.toLowerCase());
    if (btn) { e.preventDefault(); btn.click(); }
  };

  const check = () => {
    if (!allPicked) return;
    const letters = word.syllables.flat();
    const results = {};
    const typed = {};
    const attempts = [];
    targets.forEach((t, ti) => {
      const chosen = picks[ti];
      for (let i = t.start; i < t.end; i++) {
        const actual = letters[i].char.toLowerCase();
        const got = chosen[i - t.start] || '';
        const ok = chosen === t.group;
        results[i] = ok ? 'correct' : 'incorrect';
        typed[i] = got;
        attempts.push({ letter: actual, position: i, correct: ok ? 1 : 0, typed: got });
      }
    });
    onAttempts?.(word.word, attempts);
    const correct = attempts.filter(a => a.correct).length;
    onResult?.({ pct: Math.round((correct / attempts.length) * 100), results, typed });
  };

  return (
    <article className="word-card" ref={articleRef} onKeyDown={onKeyDown} aria-label={`Spelling card for ${word.word}`}>
      <div className="word-card-header">
        <div data-tutorial="audio" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <button type="button" className={`speaker-btn ${speakingNormal ? 'active' : ''}${defaultSpeed === 'normal' ? ' is-default' : ''}`}
            onClick={() => onSpeak(word.id, word.word)}
            aria-label={speakingNormal ? `Stop audio for ${word.word}` : `Hear ${word.word} at normal speed`}>
            {speakingNormal ? '⏹️' : <PlayIcon />}
          </button>
          <button type="button" className={`speaker-btn ${speakingSlow ? 'active' : ''}${defaultSpeed === 'slow' ? ' is-default' : ''}`}
            onClick={() => onSpeakSyllables?.(word.id, buildPronunciationSyllables(word))}
            aria-label={speakingSlow ? `Stop audio for ${word.word}` : `Hear ${word.word} syllable by syllable`}>
            {speakingSlow ? '⏹️' : <SlowPlayIcon />}
          </button>
          {onSpeakBoth && (
            <button type="button" className={`speaker-btn speaker-btn-both${defaultSpeed === 'both' ? ' is-default' : ''}`}
              onClick={() => onSpeakBoth(word.id, word.word, buildPronunciationSyllables(word))}
              aria-label={`Hear ${word.word} at normal speed, then slowly`}>
              <BothSpeedIcon size="1em" />
            </button>
          )}
          <FlagWordButton word={word.word} spoken={buildPronunciationSyllables(word).join('-')} />
        </div>
        <AutoplayToggle checked={autoPlay} onChange={onAutoPlayChange} />
      </div>

      <div className="syllables-wrapper" data-tutorial="blanks" style={{ justifyContent: 'center' }}>
        {word.syllables.map((syl, si) => (
          <React.Fragment key={si}>
            <div className="syllable-group">
              {syl.map(l => {
                const ti = owner.get(l.index);
                if (ti === undefined) return <div key={l.index} className="letter-box">{l.char}</div>;
                const t = targets[ti];
                const chosen = picks[ti];
                const text = chosen ? (chosen[l.index - t.start] || '') : '';
                const cls = `letter-box choice-blank${ti === active ? ' is-active' : ''}`;
                // The blank's first box is a button so a student can go back and change a pick.
                if (l.index === t.start) {
                  return (
                    <button key={l.index} type="button" className={cls} onClick={() => goTo(ti)}
                      aria-label={`${chosen ? 'Change' : 'Go to'} blank ${ti + 1}`}>
                      {text}
                    </button>
                  );
                }
                return <div key={l.index} className={cls} aria-hidden="true" onClick={() => goTo(ti)}>{text}</div>;
              })}
            </div>
            {si < word.syllables.length - 1 && <span className="syllable-separator" aria-hidden="true">&bull;</span>}
          </React.Fragment>
        ))}
      </div>

      <p style={{ margin: '0 0 -0.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--muted-foreground)', fontWeight: 600 }}>
        Pick the missing letters
      </p>

      {targets[active] && (
        <div key={active} className="choice-row" role="group"
          aria-label={targets.length > 1 ? `Choose the letters for blank ${active + 1} of ${targets.length}` : 'Choose the missing letters'}>
          {(targets[active].options || groups).map((g, gi) => (
            <button
              key={g}
              ref={gi === 0 ? firstRef : undefined}
              type="button"
              className="choice-btn"
              aria-pressed={picks[active] === g}
              onClick={() => pick(active, g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      <div className="word-card-footer">
        <div className="deck-actions">
          {onSkip && (
            <button type="button" className="btn-nav" onClick={onBack} disabled={!canBack}
              aria-label="Back to the previous card">
              <ChevronLeftIcon /><span className="btn-nav-label">Back</span>
            </button>
          )}
          <button type="button" className="btn-verify btn-check" onClick={check} disabled={!allPicked}
            aria-label={`Check your answer for ${word.word}`}>
            <TaskAltIcon /> Check
          </button>
          {onSkip && (
            <button type="button" className="btn-nav" onClick={onSkip}
              aria-label="Skip this card for now">
              <span className="btn-nav-label">Skip</span><ChevronRightIcon />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
