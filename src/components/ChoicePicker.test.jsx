// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import ChoicePicker from './ChoicePicker';
import { parseWordList } from '../utils/wordParser';
import { findTargets } from '../utils/smartHide';

const GROUPS = ['ou', 'ow', 'oi', 'oy'];
const setup = (raw) => {
  const word = parseWordList(raw)[0];
  const onResult = vi.fn();
  const onAttempts = vi.fn();
  render(<ChoicePicker word={word} targets={findTargets(word.word, GROUPS)} groups={GROUPS}
    onSpeak={() => {}} onAttempts={onAttempts} onResult={onResult} />);
  return { onResult, onAttempts };
};

describe('ChoicePicker', () => {
  afterEach(cleanup);

  it('disables Check until every blank has a pick', async () => {
    const user = userEvent.setup();
    setup('cow-boy');
    const check = screen.getByRole('button', { name: /Check your answer/ });
    expect(check).toBeDisabled();
    await user.click(screen.getByRole('group').querySelector('button'));
    expect(check).toBeDisabled();
    await user.click(screen.getByRole('group').querySelectorAll('button')[3]);
    expect(check).toBeEnabled();
  });

  it('shows one blank\'s choices at a time and moves on to the next blank after a pick, then to Check', async () => {
    const user = userEvent.setup();
    setup('cow-boy');
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(screen.getByRole('group')).toHaveAccessibleName(/blank 1 of 2/);
    await user.click(screen.getByRole('button', { name: 'ow' }));
    expect(screen.getByRole('group')).toHaveAccessibleName(/blank 2 of 2/);
    expect(screen.getByRole('group').querySelector('button')).toHaveFocus();
    expect(screen.getByRole('group').querySelector('[aria-pressed="true"]')).toBeNull();
    await user.click(screen.getByRole('group').querySelector('button'));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /Check your answer/ })).toHaveFocus());
  });

  it('lets the student click a blank to go back and change its pick', async () => {
    const user = userEvent.setup();
    setup('cow-boy');
    await user.click(screen.getByRole('button', { name: 'ou' }));
    expect(screen.getByRole('group')).toHaveAccessibleName(/blank 2 of 2/);
    await user.click(screen.getByRole('button', { name: 'Change blank 1' }));
    expect(screen.getByRole('group')).toHaveAccessibleName(/blank 1 of 2/);
    expect(screen.getByRole('button', { name: 'ou' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'ow' }));
    expect(screen.getByRole('button', { name: 'Change blank 1' })).toHaveTextContent('o');
  });

  it('lets the student type a single letter to pick it in the blank being filled', async () => {
    const user = userEvent.setup();
    const word = parseWordList('yel-low')[0];
    const targets = [
      { start: 1, end: 2, group: 'e', options: ['u', 'a', 'e', 'o'] },
      { start: 4, end: 5, group: 'o', options: ['u', 'a', 'o', 'i'] }
    ];
    const onResult = vi.fn();
    render(<ChoicePicker word={word} targets={targets} groups={[]} onSpeak={() => {}} onResult={onResult} autoFocus />);
    await user.keyboard('e');
    expect(screen.getByRole('group')).toHaveAccessibleName(/blank 2 of 2/);
    await user.keyboard('o');
    expect(screen.getByRole('group').querySelector('[aria-pressed="true"]')?.textContent).toBe('o');
    expect(screen.getByRole('button', { name: /Check your answer/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /Check your answer/ }));
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ pct: 100 }));
  });

  it('grades each group; a partly wrong answer scores the right letters', async () => {
    const user = userEvent.setup();
    const { onResult } = setup('cow-boy');
    await user.click(screen.getByRole('group').querySelectorAll('button')[1]); // ow (right)
    await user.click(screen.getByRole('group').querySelectorAll('button')[2]); // oi (wrong, should be oy)
    await user.click(screen.getByRole('button', { name: /Check your answer/ }));
    expect(onResult).toHaveBeenCalledWith({
      pct: 50,
      results: { 1: 'correct', 2: 'correct', 4: 'incorrect', 5: 'incorrect' },
      typed: { 1: 'o', 2: 'w', 4: 'o', 5: 'i' }
    });
  });

  it('marks the chosen option as pressed and fills the blanks', async () => {
    const user = userEvent.setup();
    setup('thou-sand');
    await user.click(screen.getByRole('button', { name: 'oi' }));
    expect(screen.getByRole('button', { name: 'oi' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'ou' })).toHaveAttribute('aria-pressed', 'false');
  });
});
