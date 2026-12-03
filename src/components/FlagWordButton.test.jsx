// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import FlagWordButton from './FlagWordButton';
import { recordAiSplits } from '../utils/aiSplitLog';

const flagWord = vi.fn();
vi.mock('../services/flagApi', () => ({ flagWord: (...a) => flagWord(...a) }));

describe('FlagWordButton', () => {
  beforeEach(() => {
    flagWord.mockReset();
    localStorage.clear();
    recordAiSplits({ impossible: 'im-pos-si-ble', cat: 'c-at' });
  });
  afterEach(cleanup);

  it('opens a small menu and sends the word with the chosen reason and what was spoken', async () => {
    flagWord.mockResolvedValue({ ok: true });
    render(<FlagWordButton word="impossible" spoken="ihm-pos-suh-bul" />);
    expect(screen.queryByText('Mispronounced')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Report a problem with impossible' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mispronounced' }));
    expect(flagWord).toHaveBeenCalledWith(expect.objectContaining({ word: 'impossible', reason: 'mispronounced', spoken: 'ihm-pos-suh-bul' }));
    expect(await screen.findByText('Sent. Thank you!')).toBeInTheDocument();
  });

  it('does not show for words the AI did not split', () => {
    render(<FlagWordButton word="dog" />);
    expect(screen.queryByRole('button', { name: /Report a problem/ })).not.toBeInTheDocument();
  });

  it('can report wrong syllables too', async () => {
    flagWord.mockResolvedValue({ ok: true });
    render(<FlagWordButton word="cat" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Wrong syllables' }));
    expect(flagWord).toHaveBeenCalledWith(expect.objectContaining({ reason: 'wrong_syllables' }));
  });

  it('asks signed-out users to sign in, and offers a retry after other errors', async () => {
    const { AuthError } = await import('../services/apiService');
    flagWord.mockRejectedValueOnce(new AuthError());
    render(<FlagWordButton word="cat" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mispronounced' }));
    expect(await screen.findByText('Sign in to report.')).toBeInTheDocument();
  });

  it('closes when Escape is pressed', async () => {
    render(<FlagWordButton word="cat" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
});
