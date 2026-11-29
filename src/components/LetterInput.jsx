import React from 'react';

export default function LetterInput({
  value = '',
  onChange,
  onAdvance,
  onBackspace,
  inputRef,
  ariaLabel,
  validationState = 'neutral',
  touchKeyboard = false,
  onActivate
}) {
  const handleKeyDown = (e) => {
    if (e.key === 'Backspace' && value === '') {
      e.preventDefault();
      onBackspace();
    }
  };

  const handleFocus = (e) => {
    onActivate?.();
    // Select any existing letter so the next keystroke overwrites it,
    // instead of requiring the student to move right + backspace.
    e.target.select();
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    // Take the newest character typed
    const char = raw.slice(-1);

    // Only allow letters (either case) and apostrophe (for contractions)
    if (char && !/^[a-zA-Z']$/.test(char)) {
      return;
    }

    onChange(char);
    if (char) {
      onAdvance();
    }
  };

  let stateClass = '';
  if (validationState === 'correct') stateClass = 'correct';
  if (validationState === 'incorrect') stateClass = 'incorrect';

  return (
    <div className={`letter-box input-mode ${stateClass}`}>
      <input
        ref={inputRef}
        type="text"
        maxLength={2}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onClick={handleFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck="false"
        readOnly={touchKeyboard}
        inputMode={touchKeyboard ? 'none' : undefined}
        aria-label={ariaLabel}
        className="letter-input"
      />
    </div>
  );
}
