import React, { useEffect, useMemo, useRef, useState } from 'react';
import WordCard from './WordCard';
import QuizView from './QuizView';
import VirtualKeyboard from './VirtualKeyboard';
import KeyboardFrame from './KeyboardFrame';
import ReviewModal from './ReviewModal';
import useReviewGate from '../hooks/useReviewGate';
import { cellsFromPractice } from '../utils/reviewCells';
import SpellingResult from './SpellingResult';
import RoundSummary from './RoundSummary';
import useDrill from '../hooks/useDrill';
import useCoarsePointer from '../hooks/useCoarsePointer';
import TutorialPrompt from './TutorialPrompt';
import ChoicePicker from './ChoicePicker';
import AudioCard from './AudioCard';
import { buildPlainPick } from '../utils/plainChoice';
import StageBall from './StageBall';
import AutoplayToggle from './AutoplayToggle';
import ProgressBars from './ProgressBars';
import DeckLegend from './DeckLegend';
import { CheckIcon, CloseIcon, QuestionIcon } from './SessionIcons';
import { PlayIcon, SlowPlayIcon, BothSpeedIcon } from './AudioIcons';
import { TourIcon, RefreshIcon, TaskAltIcon } from './ActionIcons';
import { buildPronunciationSyllables } from '../utils/syllablePhonetics';
import { useTutorial } from '../hooks/useTutorial';
import { PRACTICE_STEPS, QUIZ_STEPS, TUTORIAL_KEYS } from '../utils/tutorialSteps';
import { hiddenIndicesForLevel, addDays, daysLeft } from '../utils/schedule';
import { findTargets, hintsForWord } from '../utils/smartHide';
import {
  makeSession, currentWord, recordResult, recordSkip, advance as advanceSession, goTo, endEarly, sessionGrade, focusFor
} from '../utils/session';

// Auto-play repeats whichever speed button the student used last (kept across visits)
const SPEED_KEY = 'spelling_tutor_last_audio_v1';
const lastSpeed = () => { try { const v = localStorage.getItem(SPEED_KEY); return v === 'slow' || v === 'both' ? v : 'normal'; } catch { return 'normal'; } };
const setLastSpeed = (v) => { try { localStorage.setItem(SPEED_KEY, v); } catch { /* storage unavailable */ } };

const targetExists = (st) => !st.target || !!document.querySelector(`[data-tutorial="${st.target}"]`);

const fmtDay = (iso, today) => {
  if (!iso) return '';
  if (iso === today) return 'later today';
  if (iso === addDays(today, 1)) return 'tomorrow';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
};

/** One-card-at-a-time flip deck with progressive hiding and a quiz mode. */
export default function WordCardDeck({
  words, schedule, onSpeak, onSpeakSyllables, onSpeakBoth, settingsToggle = null, settingsPanel = null, settingsOpen = false, listActions = null, activePlayback, onAttempts, frictionByWord = {},
  focusGroups = [], struggleByWord = {}, hints = [], initialMode = 'practice', keyboardHidden = false, dueDate = null, quizStorageKey = null, onModeChange = null
}) {
  const { queue, today, testDate, progress, stateFor, commit, practiceAnyway, commitQuiz, refreshQueue } = schedule;
  const [mode, setMode] = useState(initialMode);
  useEffect(() => { onModeChange?.(mode); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState(null); // set once Check flips the card
  const [cardKey, setCardKey] = useState(0);
  // The session's cards, in a fixed order: dot N is the Nth card (see utils/session.js)
  const [session, setSession] = useState(() => makeSession(queue));
  const queueKey = queue.join('|');
  const sessionKeyRef = useRef(queueKey);
  const [restartTick, setRestartTick] = useState(0);
  const restartRef = useRef(false);
  const restartSession = () => { restartRef.current = true; setRestartTick(t => t + 1); gate.reset(); };
  const [legendOpen, setLegendOpen] = useState(false);
  const backRef = useRef(null);
  const kbRef = useRef(null);
  const coarse = useCoarsePointer();
  const [cardLog, setCardLog] = useState({}); // each card's first try this session: { pct, cells } (for the end-of-session review)
  const drill = useDrill();
  const restartListRef = useRef(null); // a restart on just these words (drilling), instead of the whole queue
  const gate = useReviewGate({ context: 'practice', listId: quizStorageKey ? quizStorageKey.split(':').pop() : null });
  const [canCheck, setCanCheck] = useState(false);
  const tutorial = useTutorial();
  const hasCard = words.length > 0;

  // First visit to the practice screen: run the next unseen batch (max 3 steps) once the layout settles.
  // Leaving the screen or switching modes cancels without marking anything seen.
  useEffect(() => {
    if (mode !== 'practice' || !hasCard) return undefined;
    const t = setTimeout(() => {
      tutorial.checkAndStart(TUTORIAL_KEYS.practice, PRACTICE_STEPS, {
        isAvailable: targetExists,
        onBeforeStart: () => window.scrollTo?.({ top: 0 })
      });
    }, 700);
    return () => { clearTimeout(t); tutorial.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, hasCard, tutorial.decided, tutorial.enabled]);

  const startTour = () => {
    const quiz = mode === 'quiz';
    tutorial.restart(quiz ? TUTORIAL_KEYS.quiz : TUTORIAL_KEYS.practice, quiz ? QUIZ_STEPS : PRACTICE_STEPS, { isAvailable: targetExists });
  };

  // The speed the student tapped last: auto-play repeats it on the next word and its button is outlined
  const [speed, setSpeed] = useState(lastSpeed);
  const userSpeak = (id, text) => { setLastSpeed('normal'); setSpeed('normal'); onSpeak(id, text); };
  const userSpeakSyllables = (id, syl) => { setLastSpeed('slow'); setSpeed('slow'); onSpeakSyllables?.(id, syl); };
  const userSpeakBoth = (id, text, syl) => { setLastSpeed('both'); setSpeed('both'); onSpeakBoth?.(id, text, syl); };

  const byText = useMemo(() => Object.fromEntries(words.map(w => [w.word, w])), [words]);
  const curWord = currentWord(session);
  const current = (curWord && byText[curWord]) || null;

  // Start a fresh session when the queue's words change (new list) or a restart is asked for
  // ("Keep practicing", leaving a quiz). A rebuild with the same words keeps the session.
  useEffect(() => {
    if (!restartRef.current && sessionKeyRef.current === queueKey) return;
    restartRef.current = false;
    sessionKeyRef.current = queueKey;
    setSession(makeSession(restartListRef.current ?? queue));
    restartListRef.current = null;
    setCardLog({});
    setResult(null);
    setCardKey(k => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueKey, restartTick]);

  // Freeze the level while a card is on screen (grading changes stored level immediately)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const level = useMemo(() => (current ? stateFor(current.word).level : 1), [current?.word, cardKey]);
  // Smart hiding: a list with focus letters hides the lesson's letters (see smartHide.js)
  const struggle = current ? struggleByWord[current.word] : undefined;
  // Focus retry (same letter missed twice this session): hide only those letters.
  // Frozen with the card like `level`, so grading doesn't change what's on screen.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const focus = useMemo(() => (current ? focusFor(session, current.word) : null), [current?.word, cardKey]);
  const focusTry = focus?.phase === 'focus';
  const targets = useMemo(
    () => (current && focusGroups.length ? findTargets(current.word, focusGroups) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current?.word, focusGroups.join(',')]
  );
  const smartWord = targets.length > 0;
  // Level 1 is "pick the missing letters". With lesson letters (two or more groups to choose
  // from) the choices are the lesson's groups; any other word gets one or two blanks with
  // believable wrong letters (plainChoice.js).
  const lessonPick = smartWord && level <= 1 && focusGroups.length >= 2 && !focusTry;
  const plainPick = useMemo(
    () => (current && level <= 1 && !lessonPick && !focusTry ? buildPlainPick(current.word) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current?.word, level, lessonPick, focusTry]
  );
  const useChoice = lessonPick || plainPick.length > 0;
  // Level 5 is the audio quiz: nothing shown, the student types what they hear
  const audioQuiz = level === 5 && !focusTry;
  const pickTargets = lessonPick ? targets : plainPick;
  const hiddenIndices = useMemo(
    () => {
      if (!current) return new Set();
      if (focusTry) return new Set(focus.positions);
      if (plainPick.length) return new Set(plainPick.flatMap(t => Array.from({ length: t.end - t.start }, (_, i) => t.start + i)));
      return hiddenIndicesForLevel(current.letterCount, Math.max(1, level),
        focusGroups.length ? { word: current.word, groups: focusGroups, struggle } : null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, level, focusTry, plainPick, (focus?.positions || []).join(','), focusGroups.join(','), (struggle || []).join(',')]
  );

  useEffect(() => { if (result) backRef.current?.focus(); }, [result]);

  // Optional: say each word as its card appears (also on first load). Browsers may hold the
  // first utterance until the page has had a tap or key press.
  useEffect(() => {
    if (schedule.prefs.autoSpeak === false || mode !== 'practice' || !current) return undefined;
    const t = setTimeout(() => {
      const v = lastSpeed();
      if (v === 'slow' && onSpeakSyllables) onSpeakSyllables(current.id, buildPronunciationSyllables(current));
      else if (v === 'both' && onSpeakBoth) onSpeakBoth(current.id, current.word, buildPronunciationSyllables(current));
      else onSpeak(current.id, current.word);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule.prefs.autoSpeak, mode, current?.word, cardKey]);

  // Tell the review gate when a result is on screen (see useReviewGate)
  useEffect(() => {
    if (!result || !current) return;
    gate.show({ word: current.word, correct: result.pct >= 100, cells: result.cells });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  if (!words.length) return null;

  const handleResult = ({ pct, results, typed }) => {
    const missed = Object.keys(results).filter(i => results[i] !== 'correct').map(Number);
    // A focus try only checks the tricky letters; passing it skips the commit (waiting for confirm).
    // Failing focus letters still records as a miss (pct=0) so the history ball regresses correctly.
    const commitPct = focusTry ? 0 : pct;
    const res = (focusTry && pct >= 100) ? null : commit(current.word, commitPct);
    setSession(sess => recordResult(sess, pct, missed));
    const cells = cellsFromPractice(current.word, typed, missed);
    setCardLog(l => (l[current.word] ? l : { ...l, [current.word]: { pct, cells } }));
    setResult({ pct, results, typed, res, focusTry, cells });
  };

  const move = (fn) => {
    setSession(fn);
    setResult(null);
    setCardKey(k => k + 1);
  };
  const goNext = () => move(advanceSession);
  // Leaving a missed card too fast opens the review popup instead
  const nextCard = () => gate.guard(goNext);
  const skipCard = () => move(sess => advanceSession(recordSkip(sess)));
  const goBack = () => move(sess => goTo(sess, sess.idx - 1));
  const goToCard = (i) => move(sess => goTo(sess, i));
  const endSession = () => move(endEarly);

  // An assigned list's due date stands in for the deck's own test date
  const dayShown = dueDate || testDate;
  const left = daysLeft(today, dayShown);
  const word = dueDate ? 'Due' : 'Test';
  const testLine = dayShown
    ? (left > 0 ? `${word} in ${left} ${left === 1 ? 'day' : 'days'} (${fmtDay(dayShown, today)})`
      : dayShown < today ? (dueDate ? 'Overdue' : 'Test day!') : `${word} day!`)
    : 'No test date set (see Settings)';

  const tabs = (
    <>
    <div className="deck-bar">
      {settingsOpen ? listActions : (
        <div className="deck-tabs" role="group" aria-label="Mode" data-tutorial="modes">
          <button type="button" className="deck-tab" aria-pressed={mode === 'practice'} onClick={() => setMode('practice')}>Practice</button>
          <button type="button" className="deck-tab" aria-pressed={mode === 'quiz'} onClick={() => setMode('quiz')}>Quiz</button>
        </div>
      )}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        {!settingsOpen && (
          <button type="button" className="btn-secondary-sm" onClick={startTour} aria-label="Restart the guided tour"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
            <TourIcon size="1.1em" />Tour
          </button>
        )}
        {settingsToggle}
      </div>
    </div>
    {settingsPanel}
    <div className="deck-test-line">{testLine}</div>
    </>
  );

  if (mode === 'quiz') {
    return (
      <div className="deck">
        {tabs}
        <QuizView
          words={words}
          isMastered={(w) => !!progress.words[w]?.mastered}
          onSpeak={onSpeak}
          onSpeakSyllables={onSpeakSyllables}
          onSpeakBoth={onSpeakBoth}
          onAttempts={onAttempts}
          commitQuiz={commitQuiz}
          onExit={() => { refreshQueue(); restartSession(); setMode('practice'); }}
          keyboardHidden={keyboardHidden}
          storageKey={quizStorageKey}
          historyFor={(w) => progress.words[w]?.history || []}
          caseSensitive={!!schedule.prefs.caseSensitive}
        />
      </div>
    );
  }

  const statusLabel = { ok: 'scored 100% on the first try', retry: 'right on a later try', assisted: 'finished with a focus retry', miss: 'missed', skip: 'skipped' };
  const dotIcon = { ok: <CheckIcon />, retry: <CheckIcon />, assisted: <CheckIcon />, miss: <CloseIcon />, skip: <QuestionIcon /> };
  const strip = (
    <div data-tutorial="strip">
      <div className="deck-strip session" role="list" aria-label="Session cards">
        {session.order.map((word, i) => {
          const done = session.status[word] === 'ok';
          // Green check = right on the first try; gray check = right only on a later try (or after a focus retry)
          const st = done && session.assisted?.[word] ? 'assisted'
            : done && (session.firstPct?.[word] ?? 100) < 100 ? 'retry'
            : session.status[word];
          const isCurrent = !session.ended && i === session.idx;
          return (
            <button
              key={word}
              type="button"
              role="listitem"
              className={`sess-dot ${st || ''} ${isCurrent ? 'current' : ''}`}
              aria-label={`Card ${i + 1} of ${session.order.length}: ${statusLabel[st] || (isCurrent ? 'current' : 'not reached yet')}${isCurrent ? '' : '. Go to this card'}`}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => goToCard(i)}
            >
              {dotIcon[st]}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!current) {
    const grade = sessionGrade(session);
    const upcoming = Object.values(progress.words).filter(s => !s.mastered && s.due).map(s => s.due).sort()[0];
    const outcomes = session.order.filter(w => cardLog[w]).map(w => ({ word: w, ok: cardLog[w].pct >= 100, pct: cardLog[w].pct, cells: cardLog[w].cells }));
    // Drill on a subset (missed, hardest, ...): a new session on just those words
    const startRound = (list, mode) => {
      drill.apply(list, mode, outcomes);
      restartListRef.current = list.map(w => w.word);
      restartSession();
    };
    return (
      <div className="deck">
        {tabs}
        {strip}
        <div className="deck-card-center">
          {grade ? (
            <RoundSummary
              subject="Practice"
              gradeTitle="Session grade"
              grade={grade}
              headline={`${grade.perfect} of ${grade.cards} ${grade.cards === 1 ? 'card' : 'cards'} right on the first try`}
              outcomes={outcomes}
              words={words}
              isMastered={(w) => !!progress.words[w]?.mastered}
              historyFor={(w) => progress.words[w]?.history || []}
              base={drill.base}
              drilled={drill.drilled}
              onStart={startRound}
              extra={(
                <>
                  {upcoming && <p className="quiz-note" style={{ margin: 0, textAlign: 'center' }}>Next words come back {fmtDay(upcoming, today)}.</p>}
                  <button type="button" className="btn-verify btn-verify-alt quiz-choice" onClick={() => { practiceAnyway(); restartSession(); }}><RefreshIcon /> Keep practicing</button>
                  <button type="button" className="btn-secondary-sm quiz-choice" onClick={() => setMode('quiz')}><TaskAltIcon /> Take a quiz</button>
                </>
              )}
            />
          ) : (
            <>
              <p style={{ fontWeight: 800, fontSize: '1.3rem', margin: 0 }}>All done for today!</p>
              {upcoming && <p className="deck-message" style={{ margin: 0 }}>Next words come back {fmtDay(upcoming, today)}.</p>}
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn-verify" onClick={() => { practiceAnyway(); restartSession(); }}>Keep practicing</button>
                <button type="button" className="btn-secondary-sm" onClick={() => setMode('quiz')}>Take a quiz</button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const letters = current.syllables.flat();
  const dock = coarse && !useChoice && !keyboardHidden;
  return (
    <div className={`deck${dock ? ' deck-has-dock' : ''}`}>
      {tabs}
      <TutorialPrompt onAccept={() => tutorial.checkAndStart(TUTORIAL_KEYS.practice, PRACTICE_STEPS, { isAvailable: targetExists })} />
      {strip}
      <p className="deck-focus-note" role="status">{focusTry && !result ? '🎯 Focus on the tricky letter' : ''}</p>
      <div className={`deck-flip ${result ? 'flipped' : ''}`}>
        <div className="deck-flip-inner">
          <div
            className="deck-face front"
            aria-hidden={!!result}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const check = e.currentTarget.querySelector('.btn-verify');
              if (check && !check.disabled) { e.preventDefault(); check.click(); }
            }}
          >
            {useChoice ? (
              <ChoicePicker
                key={`${current.id}-${cardKey}`}
                word={current}
                targets={pickTargets}
                groups={focusGroups}
                onSpeak={userSpeak}
                onSpeakSyllables={userSpeakSyllables}
                onSpeakBoth={onSpeakBoth ? userSpeakBoth : undefined}
                autoPlay={schedule.prefs.autoSpeak !== false}
                defaultSpeed={speed}
                onAutoPlayChange={(v) => schedule.setPrefs({ autoSpeak: v })}
                onBack={goBack}
                onSkip={skipCard}
                canBack={session.idx > 0}
                activePlayback={activePlayback}
                onAttempts={onAttempts}
                autoFocus
                onResult={handleResult}
              />
            ) : audioQuiz ? (
              <AudioCard
                key={`${current.id}-${cardKey}`}
                word={current}
                onSpeak={userSpeak}
                onSpeakSyllables={userSpeakSyllables}
                onSpeakBoth={onSpeakBoth ? userSpeakBoth : undefined}
                activePlayback={activePlayback}
                onAttempts={onAttempts}
                autoFocus
                keyboardRef={kbRef}
                onCanCheck={setCanCheck}
                onResult={handleResult}
                onBack={goBack}
                onSkip={skipCard}
                canBack={session.idx > 0}
                autoPlay={schedule.prefs.autoSpeak !== false}
                defaultSpeed={speed}
                onAutoPlayChange={(v) => schedule.setPrefs({ autoSpeak: v })}
                touchKeyboard={coarse}
                caseSensitive={!!schedule.prefs.caseSensitive}
              />
            ) : (
            <WordCard
              key={`${current.id}-${cardKey}`}
              word={current}
              hiddenIndices={hiddenIndices}
              onHide={() => {}}
              onShow={() => {}}
              onSpeak={userSpeak}
              onSpeakSyllables={userSpeakSyllables}
              onSpeakBoth={onSpeakBoth ? userSpeakBoth : undefined}
              activePlayback={activePlayback}
              onAttempts={onAttempts}
              friction={frictionByWord[current.word] || 0}
              deckMode
              autoPlay={schedule.prefs.autoSpeak !== false}
              defaultSpeed={speed}
              caseSensitive={!!schedule.prefs.caseSensitive}
              onAutoPlayChange={(v) => schedule.setPrefs({ autoSpeak: v })}
              autoFocus
              keyboardRef={kbRef}
              onCanCheck={setCanCheck}
              onResult={handleResult}
              onBack={goBack}
              onSkip={skipCard}
              canBack={session.idx > 0}
            />
            )}
          </div>
          <div className="deck-face back" aria-hidden={!result}>
            {result && (
              <div
                className="deck-back"
                ref={backRef}
                tabIndex={-1}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); nextCard(); } }}
              >
                <div className="word-card-header" style={{ width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button type="button" className={`speaker-btn${speed === 'normal' ? ' is-default' : ''}`} onClick={() => userSpeak(current.id, current.word)}
                      aria-label={`Hear ${current.word} at normal speed`}><PlayIcon /></button>
                    <button type="button" className={`speaker-btn${speed === 'slow' ? ' is-default' : ''}`}
                      onClick={() => userSpeakSyllables(current.id, buildPronunciationSyllables(current))}
                      aria-label={`Hear ${current.word} syllable by syllable`}><SlowPlayIcon /></button>
                    {onSpeakBoth && (
                      <button type="button" className={`speaker-btn speaker-btn-both${speed === 'both' ? ' is-default' : ''}`}
                        onClick={() => userSpeakBoth(current.id, current.word, buildPronunciationSyllables(current))}
                        aria-label={`Hear ${current.word} at normal speed, then slowly`}><BothSpeedIcon size="1em" /></button>
                    )}
                  </div>
                  <AutoplayToggle checked={schedule.prefs.autoSpeak !== false}
                    onChange={(v) => schedule.setPrefs({ autoSpeak: v })} />
                </div>
                <SpellingResult cells={result.cells} word={current.word} correct={result.pct >= 100} />
                {result.focusTry ? (
                  <p className="deck-message">{result.pct >= 100 ? 'Nice! Now try the whole word again.' : 'Almost! Try the tricky letter again.'}</p>
                ) : result.pct < 100 && focusFor(session, current.word)?.phase === 'focus' && (
                  <p className="deck-message">Next time, just the tricky letter.</p>
                )}
                {result.pct < 100 && hintsForWord(current.word, focusGroups, hints).slice(0, 1).map(h => (
                  <p key={h} className="deck-hint">💡 {h}</p>
                ))}
                <div className="deck-section-label">Progress History</div>
                <ProgressBars attempts={progress.words[current.word]?.history || []} />
                <button type="button" className="btn-verify" onClick={nextCard}>Next card</button>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="deck-end">
        <button type="button" className="btn-secondary-sm" onClick={() => setLegendOpen(true)}>Legend</button>
        <button type="button" className="btn-secondary-sm" onClick={endSession}>End session</button>
      </div>
      {legendOpen && <DeckLegend onClose={() => setLegendOpen(false)} />}
      <ReviewModal gate={gate} hasKeyboard={dock} />
      {dock && (
        <KeyboardFrame dock>
          <VirtualKeyboard
            onChar={(c) => { if (gate.modal) gate.keyRef.current?.press(c); else if (!result) kbRef.current?.press(c); }}
            onBackspace={() => { if (!gate.modal && !result) kbRef.current?.backspace(); }}
            onEnter={() => { if (gate.modal) gate.keyRef.current?.enter?.(); else kbRef.current?.check(); }}
            enterDisabled={!!result || !canCheck}
            enterLabel="Check"
            onPrev={goBack}
            prevDisabled={session.idx === 0}
            onNext={result ? nextCard : skipCard}
            nextLabel={result ? 'Next card' : 'Skip this card for now'}
            onPlay={() => userSpeak(current.id, current.word)}
            defaultSpeed={speed}
            onPlaySlow={() => userSpeakSyllables(current.id, buildPronunciationSyllables(current))}
            onPlayBoth={onSpeakBoth ? () => userSpeakBoth(current.id, current.word, buildPronunciationSyllables(current)) : undefined}
          />
        </KeyboardFrame>
      )}
    </div>
  );
}
