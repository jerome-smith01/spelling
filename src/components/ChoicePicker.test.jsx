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
    expect(screen.getAllByRole('group')).toHaveLength(2);
    const [first, second] = screen.getAllByRole('group');
    await user.click(first.querySelector('button'));
    expect(check).toBeDisabled();
    await user.click(second.querySelectorAll('button')[3]);
    expect(check).toBeEnabled();
  });

  it('moves focus to the next open blank after a pick, then to Check', async () => {
    const user = userEvent.setup();
    setup('cow-boy');
    const [first, second] = screen.getAllByRole('group');
    await user.click(first.querySelector('button'));
    expect(second.querySelector('button')).toHaveFocus();
    await user.click(second.querySelector('button'));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: /Check your answer/ })).toHaveFocus());
  });

  it('lets the student type a single letter to pick it in the first open blank', async () => {
    const user = userEvent.setup();
    const word = parseWordList('hand-some')[0];
    const targets = [
      { start: 1, end: 2, group: 'a', options: ['e', 'a', 'i', 'o'] },
      { start: 7, end: 8, group: 'e', options: ['u', 'i', 'e', 'o'] }
    ];
    render(<ChoicePicker word={word} targets={targets} groups={[]} onSpeak={() => {}} onResult={() => {}} />);
    const [first, second] = screen.getAllByRole('group');
    first.querySelector('button').focus(); // the deck autofocuses the first choice
    await user.keyboard('a');
    expect(first.querySelector('[aria-pressed="true"]')?.textContent).toBe('a');
    expect(second.querySelector('[aria-pressed="true"]')).toBeNull();
    await user.keyboard('e');
    expect(second.querySelector('[aria-pressed="true"]')?.textContent).toBe('e');
    expect(screen.getByRole('button', { name: /Check your answer/ })).toBeEnabled();
  });

  it('grades each group; a partly wrong answer scores the right letters', async () => {
    const user = userEvent.setup();
    const { onResult } = setup('cow-boy');
    const [first, second] = screen.getAllByRole('group');
    await user.click(first.querySelectorAll('button')[1]); // ow (right)
    await user.click(second.querySelectorAll('button')[2]); // oi (wrong, should be oy)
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
