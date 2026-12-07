// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import SyllableSuggestions, { bannerText, timeAgo } from './SyllableSuggestions';

const getSuggestionInbox = vi.fn();
const decideSuggestion = vi.fn();
vi.mock('../services/suggestionApi', () => ({
  getSuggestionInbox: (...a) => getSuggestionInbox(...a),
  decideSuggestion: (...a) => decideSuggestion(...a)
}));
let auth = { isLoggedIn: true };
let learner = { kidMode: false };
const saveWords = vi.fn();
let lists = [];
vi.mock('../hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('../hooks/useLearner', () => ({ useLearner: () => learner }));
vi.mock('../hooks/useLists', () => ({ useLists: () => ({ lists, saveWords, ready: true }) }));

const LIST_ID = '22222222-2222-4222-8222-222222222222';
const item = (over = {}) => ({
  id: 's1', list_id: LIST_ID, list_name: 'Week 6', word: 'handsome', current_split: 'han-dsome',
  suggested_split: 'hand-some', list_split: 'han-dsome', sender: 'Jerome', created_at: '2026-12-07 12:00:00', ...over
});

describe('SyllableSuggestions (list owner)', () => {
  beforeEach(() => {
    auth = { isLoggedIn: true };
    learner = { kidMode: false };
    lists = [{ id: LIST_ID, name: 'Week 6', wordsRaw: '1. han-dsome (hand-sum)\nkit-ten' }];
    getSuggestionInbox.mockReset();
    decideSuggestion.mockReset();
    saveWords.mockReset();
  });
  afterEach(cleanup);

  it('words the banner by sender and count', () => {
    expect(bannerText([item()])).toBe('Jerome suggested 1 syllable fix');
    expect(bannerText([item(), item({ id: 's2' })])).toBe('Jerome suggested 2 syllable fixes');
    expect(bannerText([item(), item({ id: 's2', sender: 'Ann' })])).toBe('2 syllable fixes suggested');
    expect(timeAgo('2026-12-07 12:00:00', Date.parse('2026-12-07T15:00:00Z'))).toBe('3 h ago');
  });

  it('shows nothing when there is nothing to review, and never in kid mode', async () => {
    getSuggestionInbox.mockResolvedValue([]);
    const { container } = render(<SyllableSuggestions />);
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    cleanup();
    learner = { kidMode: true };
    getSuggestionInbox.mockResolvedValue([item()]);
    const kid = render(<SyllableSuggestions />);
    await Promise.resolve();
    expect(kid.container).toBeEmptyDOMElement();
    expect(getSuggestionInbox).toHaveBeenCalledTimes(1);   // the kid-mode render does not even ask
  });

  it('Accept closes the suggestion and saves the new split into the list, keeping the respelling', async () => {
    getSuggestionInbox.mockResolvedValue([item()]);
    decideSuggestion.mockResolvedValue({ ok: true });
    render(<SyllableSuggestions />);
    expect(await screen.findByText('Jerome suggested 1 syllable fix')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Review 1 syllable fix' }));
    const card = screen.getByRole('listitem', { name: 'handsome, from Jerome' });
    expect(within(card).getByText('han-dsome')).toBeInTheDocument();
    expect(within(card).getByText('hand-some')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Accept hand-some for handsome' }));
    expect(decideSuggestion).toHaveBeenCalledWith('s1', 'accepted');
    expect(saveWords).toHaveBeenCalledWith(LIST_ID, '1. hand-some (hand-sum)\nkit-ten');
    expect(screen.queryByText(/syllable fix/)).not.toBeInTheDocument();
  });

  it('Edit lets the owner adjust the split first', async () => {
    getSuggestionInbox.mockResolvedValue([item()]);
    decideSuggestion.mockResolvedValue({ ok: true });
    render(<SyllableSuggestions />);
    await userEvent.click(await screen.findByRole('button', { name: /Review/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit the split for handsome' }));
    const input = screen.getByLabelText('Syllables');
    await userEvent.clear(input);
    await userEvent.type(input, 'hand-sum');
    expect(screen.getByRole('alert')).toHaveTextContent('Letters must spell handsome');
    await userEvent.clear(input);
    await userEvent.type(input, 'hands-ome');
    await userEvent.click(screen.getByRole('button', { name: 'Save hands-ome for handsome' }));
    expect(saveWords).toHaveBeenCalledWith(LIST_ID, '1. hands-ome (hand-sum)\nkit-ten');
  });

  it('Dismiss closes it without touching the list; a changed word offers only Dismiss', async () => {
    lists = [{ id: LIST_ID, name: 'Week 6', wordsRaw: 'hands-ome\nkit-ten' }];
    getSuggestionInbox.mockResolvedValue([item()]);
    decideSuggestion.mockResolvedValue({ ok: true });
    render(<SyllableSuggestions />);
    await userEvent.click(await screen.findByRole('button', { name: /Review/ }));
    expect(screen.getByText('This word changed since.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss the fix for handsome' }));
    expect(decideSuggestion).toHaveBeenCalledWith('s1', 'dismissed');
    expect(saveWords).not.toHaveBeenCalled();
  });

  it('keeps the card and the list as they were when the server cannot be reached', async () => {
    getSuggestionInbox.mockResolvedValue([item()]);
    decideSuggestion.mockRejectedValue(new Error('offline'));
    render(<SyllableSuggestions />);
    await userEvent.click(await screen.findByRole('button', { name: /Review/ }));
    await userEvent.click(screen.getByRole('button', { name: /Accept/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server. Try again.');
    expect(saveWords).not.toHaveBeenCalled();
  });
});
