// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import FlagWordButton from './FlagWordButton';
import { SyllableFixContext } from '../hooks/useSyllableFix';
import { ApiError } from '../services/apiService';

const suggestSyllables = vi.fn();
vi.mock('../services/suggestionApi', () => ({ suggestSyllables: (...a) => suggestSyllables(...a) }));
vi.mock('../services/flagApi', () => ({ flagWord: vi.fn() }));

const LIST_ID = '22222222-2222-4222-8222-222222222222';
const fix = { listId: LIST_ID, splitFor: (w) => (w === 'handsome' ? 'han-dsome' : null) };
const renderFlag = (value = fix, word = 'handsome') => render(
  <SyllableFixContext.Provider value={value}><FlagWordButton word={word} spoken="hand-sum" /></SyllableFixContext.Provider>
);
const openFix = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Report a problem with handsome' }));
  await userEvent.click(screen.getByRole('menuitem', { name: /Syllables\s+look wrong/ }));
  return screen.getByLabelText('Fix the syllables');
};

describe('FlagWordButton: syllable fix suggestions', () => {
  beforeEach(() => suggestSyllables.mockReset());
  afterEach(cleanup);

  it('is not offered on a list the user can edit (no context)', async () => {
    render(<FlagWordButton word="handsome" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    expect(screen.queryByRole('menuitem', { name: /Syllables/ })).not.toBeInTheDocument();
  });

  it('opens the menu centered on the screen, outside the card, placed under the flag', async () => {
    const { container } = renderFlag();
    await userEvent.click(screen.getByRole('button', { name: 'Report a problem with handsome' }));
    const menu = screen.getByRole('menu');
    expect(container.contains(menu)).toBe(false);          // portaled to <body>, so a card cannot clip it
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.top).toMatch(/px$/);
    expect(menu.style.visibility).not.toBe('hidden');
    await userEvent.click(screen.getByRole('menuitem', { name: /Syllables\s+look wrong/ }));
    expect(screen.getByLabelText('Fix the syllables')).toBeInTheDocument();   // a tap inside the portal does not close it
  });

  it('in kid mode it is still offered, without the onboarding tip target', async () => {
    const { container } = renderFlag({ ...fix, kid: true });
    expect(container.querySelector('[data-tutorial="syllable-fix"]')).toBeNull();
    expect(await openFix()).toHaveValue('han-dsome');
    cleanup();
    expect(renderFlag().container.querySelector('[data-tutorial="syllable-fix"]')).not.toBeNull();
  });

  it('opens a box with the current split and sends the fix to the list owner', async () => {
    suggestSyllables.mockResolvedValue({ ok: true });
    renderFlag();
    const input = await openFix();
    expect(input).toHaveValue('han-dsome');
    const send = screen.getByRole('button', { name: /Send/ });
    expect(send).toBeDisabled();   // nothing changed yet
    await userEvent.clear(input);
    await userEvent.type(input, 'Hand Some');
    expect(send).toBeEnabled();
    await userEvent.click(send);
    expect(suggestSyllables).toHaveBeenCalledWith({ listId: LIST_ID, word: 'handsome', current: 'han-dsome', suggested: 'hand-some' });
    expect(await screen.findByText('Sent. Thank you!')).toBeInTheDocument();
  });

  it('will not send when the letters no longer spell the word', async () => {
    renderFlag();
    const input = await openFix();
    await userEvent.clear(input);
    await userEvent.type(input, 'hand-sum');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Letters must spell handsome');
    expect(screen.getByRole('button', { name: /Send/ })).toBeDisabled();
    fireEvent.submit(input.closest('form'));
    expect(suggestSyllables).not.toHaveBeenCalled();
  });

  it("shows the server's short reason, and keys typed in the box do not reach the card behind it", async () => {
    suggestSyllables.mockRejectedValueOnce(new ApiError('A fix for this word is already waiting.', 409));
    const onCardKey = vi.fn();
    render(
      <div onKeyDown={onCardKey}>
        <SyllableFixContext.Provider value={fix}><FlagWordButton word="handsome" /></SyllableFixContext.Provider>
      </div>
    );
    const input = await openFix();
    await userEvent.clear(input);
    await userEvent.type(input, 'hand-some{Enter}');
    expect(onCardKey).not.toHaveBeenCalled();
    expect(suggestSyllables).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent('A fix for this word is already waiting.');
  });

  it('is not offered for a word the list does not split', async () => {
    renderFlag(fix, 'kitten');
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    expect(screen.queryByRole('menuitem', { name: /Syllables/ })).not.toBeInTheDocument();
  });
});
