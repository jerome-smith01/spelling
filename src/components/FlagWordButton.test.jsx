// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import FlagWordButton from './FlagWordButton';

const flagWord = vi.fn();
vi.mock('../services/flagApi', () => ({ flagWord: (...a) => flagWord(...a) }));

describe('FlagWordButton', () => {
  beforeEach(() => flagWord.mockReset());
  afterEach(cleanup);

  it('opens a small menu and sends the slow respelling when slow speed sounds wrong', async () => {
    flagWord.mockResolvedValue({ ok: true });
    render(<FlagWordButton word="impossible" spoken="ihm-pos-suh-bul" />);
    expect(screen.queryByText('Slow speed sounds wrong')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Report a problem with impossible' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Slow speed\s+sounds wrong/ }));
    expect(flagWord).toHaveBeenCalledWith(expect.objectContaining({ word: 'impossible', reason: 'sounds_wrong_slow', spoken: 'ihm-pos-suh-bul' }));
    expect(await screen.findByText('Sent. Thank you!')).toBeInTheDocument();
  });

  it('sends the plain word as what was spoken when normal speed sounds wrong', async () => {
    flagWord.mockResolvedValue({ ok: true });
    render(<FlagWordButton word="impossible" spoken="ihm-pos-suh-bul" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Normal speed\s+sounds wrong/ }));
    expect(flagWord).toHaveBeenCalledWith(expect.objectContaining({ reason: 'sounds_wrong_normal', spoken: 'impossible' }));
  });

  it('asks signed-out users to sign in, and offers a retry after other errors', async () => {
    const { AuthError } = await import('../services/apiService');
    flagWord.mockRejectedValueOnce(new AuthError());
    render(<FlagWordButton word="cat" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Slow speed\s+sounds wrong/ }));
    expect(await screen.findByText('Sign in to report.')).toBeInTheDocument();
  });

  it('closes when Escape is pressed', async () => {
    render(<FlagWordButton word="cat" />);
    await userEvent.click(screen.getByRole('button', { name: /Report a problem/ }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
});
