// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

const fam = vi.hoisted(() => ({
  data: null, calls: {}, verify: null, impl: {}, assigned: [], me: { id: 'u1', email: 'parent@example.com', name: 'Pat' }
}));

vi.mock('./services/apiService', async (importOriginal) => ({
  ...(await importOriginal()),
  getMe: () => Promise.resolve(fam.me)
}));
vi.mock('./services/familyApi', async (importOriginal) => ({
  ...(await importOriginal()),
  getFamily: () => Promise.resolve(JSON.parse(JSON.stringify(fam.data))),
  getAssignedLists: () => Promise.resolve(JSON.parse(JSON.stringify(fam.assigned))),
  addChild: (v) => { (fam.calls.addChild ||= []).push(v); return fam.impl.addChild ? fam.impl.addChild(v) : Promise.resolve({}); },
  updateChild: (id, v) => { (fam.calls.updateChild ||= []).push([id, v]); return Promise.resolve({}); },
  deleteChild: (id) => { (fam.calls.deleteChild ||= []).push(id); return Promise.resolve(null); },
  verifyPin: (pin) => fam.verify(pin),
  setPin: (pin, cur) => { (fam.calls.setPin ||= []).push([pin, cur]); return Promise.resolve({ pin_set: true }); },
  removePin: (pin) => { (fam.calls.removePin ||= []).push(pin); return Promise.resolve({ pin_set: false }); }
}));

import App from './App';
import { setActiveLearner, getActiveLearner } from './services/activeLearner';
import { LISTS_KEY } from './services/storageService';

const ME = { id: 'u1', kind: 'self', role: 'self', display_name: '', avatar: null, grade: 3, can_assign: true, can_view_reports: true };
const MAYA = { id: 'kid-maya', kind: 'managed', role: 'owner', display_name: 'Maya', avatar: '🐼', grade: 2, can_assign: true, can_view_reports: true };
const LEO = { id: 'kid-leo', kind: 'managed', role: 'owner', display_name: 'Leo', avatar: '🦊', grade: 1, can_assign: true, can_view_reports: true };

// A grown-up's own deck on this device (a test list), and one deck assigned to the child
const PARENT_DECK_ID = '11111111-1111-4111-8111-111111111111';
const parentDeck = { id: PARENT_DECK_ID, name: 'Pat test list', wordsRaw: 'apple\nberry', isDefault: 0, updatedAt: '2026-01-01T00:00:00.000Z', dirty: false, deleted: false, focusGroups: [], hints: [] };
const ASSIGNED = {
  assignment_id: 'as-1', list_id: '22222222-2222-4222-8222-222222222222', list_name: 'Maya spelling words',
  words_raw: 'cat\ndog', created_at: '2026-01-02T00:00:00.000Z', due_at: null, percent: 0, complete: false,
  focus_groups: [], hints: []
};

const open = (path) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
const nav = () => screen.findByRole('navigation', { name: 'Main Navigation' });

beforeEach(() => {
  localStorage.clear();
  setActiveLearner({ id: null });
  fam.calls = {};
  fam.impl = {};
  fam.assigned = [];
  fam.verify = async () => ({ ok: true });
  fam.data = { learners: [ME, MAYA, LEO], pin_set: false, max_children: 8, avatars: ['🦊', '🐼'] };
  window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('[]', { status: 200 }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('kid mode', () => {
  it('shows the children and starts kid mode when one is chosen', async () => {
    const user = userEvent.setup();
    open('/who');
    await user.click(await screen.findByRole('button', { name: /Maya/ }));
    expect(getActiveLearner()).toEqual({ id: 'kid-maya', kid: true });
    // Back on the decks: their own progress, but no Profile or Family tabs and no Log out
    const links = within(await nav()).getAllByRole('link').map(a => a.textContent);
    expect(links).toEqual(['Decks', 'Progress']);
    expect(await screen.findByRole('link', { name: /Maya is practicing/ })).toBeInTheDocument();
    expect(screen.queryByText('Account Settings')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ New deck' })).not.toBeInTheDocument();
  });

  it('sends a child away from grown-up screens', async () => {
    setActiveLearner({ id: 'kid-maya', kid: true });
    for (const path of ['/profile', '/family', '/lab', '/classes', '/join']) {
      cleanup();
      open(path);
      expect(await screen.findByRole('heading', { name: 'My decks' })).toBeInTheDocument();
    }
  });

  it('hides deck settings, word import and the speed panel while a child practices', async () => {
    setActiveLearner({ id: 'kid-maya', kid: true });
    fam.assigned = [ASSIGNED];
    open(`/lists/${ASSIGNED.list_id}`);
    expect(await screen.findByLabelText('Spelling Practice Controls')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Settings/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Speed/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Import Words/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /guided tour/ })).toBeInTheDocument();   // Tour sits on the Practice/Quiz row
  });

  it('shows the assignment due date on the practice screen instead of "No test date set"', async () => {
    setActiveLearner({ id: 'kid-maya', kid: true });
    const due = new Date(Date.now() + 3 * 86400000);
    const iso = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
    fam.assigned = [{ ...ASSIGNED, due_at: iso }];
    open(`/lists/${ASSIGNED.list_id}`);
    expect(await screen.findByText(/Due in 3 days/)).toBeInTheDocument();
    expect(screen.queryByText(/No test date set/)).not.toBeInTheDocument();
  });

  it('lets the grown-up delete the built-in default deck, and it stays gone', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    open('/lists/default');
    await user.click(await screen.findByRole('button', { name: /Settings/ }));
    await user.click(screen.getByRole('button', { name: 'Delete deck' }));
    expect(await screen.findByRole('heading', { name: 'My decks' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/3rd-Grade Default/)).not.toBeInTheDocument();
    expect(localStorage.getItem('spelling_tutor_default_hidden_v1')).toBe('1');
  });

  it('shows a child only the lists assigned to them, never the grown-up\'s own decks', async () => {
    localStorage.setItem(LISTS_KEY, JSON.stringify([parentDeck]));
    setActiveLearner({ id: 'kid-maya', kid: true });
    fam.assigned = [ASSIGNED];
    open('/');
    expect(await screen.findByLabelText('Assigned Maya spelling words')).toBeInTheDocument();
    expect(screen.queryByLabelText('Deck Pat test list')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Deck /)).not.toBeInTheDocument();          // not even the built-in default deck
    expect(screen.queryByLabelText('Sort by')).not.toBeInTheDocument();
  });

  it('tells a child when nothing is assigned yet', async () => {
    localStorage.setItem(LISTS_KEY, JSON.stringify([parentDeck]));
    setActiveLearner({ id: 'kid-maya', kid: true });
    open('/');
    expect(await screen.findByText(/Nothing has been assigned yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Deck /)).not.toBeInTheDocument();
  });

  it('will not open a grown-up\'s deck or the default deck for a child, even by link', async () => {
    localStorage.setItem(LISTS_KEY, JSON.stringify([parentDeck]));
    setActiveLearner({ id: 'kid-maya', kid: true });
    fam.assigned = [ASSIGNED];
    for (const id of [PARENT_DECK_ID, 'default']) {
      cleanup();
      open(`/lists/${id}`);
      expect(await screen.findByText('List not found')).toBeInTheDocument();
      expect(screen.queryByLabelText('Spelling Practice Controls')).not.toBeInTheDocument();
    }
  });

  it('still shows a grown-up (or a student on their own login) their own decks', async () => {
    localStorage.setItem(LISTS_KEY, JSON.stringify([parentDeck]));
    open('/');
    expect(await screen.findByLabelText('Deck Pat test list')).toBeInTheDocument();
    expect(screen.getByLabelText('Sort by')).toBeInTheDocument();
  });

  it('without a PIN the grown-up tile leaves kid mode straight away', async () => {
    const user = userEvent.setup();
    setActiveLearner({ id: 'kid-maya', kid: true });
    open('/who');
    await user.click(await screen.findByRole('button', { name: /Grown-up/ }));
    expect(getActiveLearner()).toEqual({ id: null, kid: false });
    expect(await screen.findByRole('link', { name: 'Progress' })).toBeInTheDocument();
  });

  it('with a PIN: wrong PIN stays locked, the right one lets a grown-up in', async () => {
    const user = userEvent.setup();
    fam.data.pin_set = true;
    fam.verify = async (pin) => {
      if (pin === '1234') return { ok: true };
      const err = new Error('That PIN is not right.');
      err.name = 'ApiError';
      err.status = 403;
      throw err;
    };
    setActiveLearner({ id: 'kid-maya', kid: true });
    open('/who');
    await user.click(await screen.findByRole('button', { name: /Grown-up/ }));

    const pin = await screen.findByLabelText('PIN');
    await user.type(pin, '0000');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That PIN is not right.');
    expect(getActiveLearner().kid).toBe(true);

    await user.type(screen.getByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(getActiveLearner()).toEqual({ id: null, kid: false }));
  });

  it('switching to a sibling in kid mode also needs the PIN', async () => {
    const user = userEvent.setup();
    fam.data.pin_set = true;
    setActiveLearner({ id: 'kid-maya', kid: true });
    open('/who');
    await user.click(await screen.findByRole('button', { name: /Leo/ }));
    expect(getActiveLearner().id).toBe('kid-maya');   // not yet
    await user.type(await screen.findByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(getActiveLearner()).toEqual({ id: 'kid-leo', kid: true }));
  });

  it('forgets a child who was deleted elsewhere', async () => {
    setActiveLearner({ id: 'kid-gone', kid: true });
    open('/');
    await waitFor(() => expect(getActiveLearner()).toEqual({ id: null, kid: false }));
  });
});

describe('Family page', () => {
  it('lists the children and starts kid mode with "Practice as"', async () => {
    const user = userEvent.setup();
    open('/family');
    const maya = await screen.findByRole('listitem', { name: 'Child Maya' });
    expect(within(maya).getByText('Grade 2')).toBeInTheDocument();
    await user.click(within(maya).getByRole('button', { name: 'Practice as Maya' }));
    expect(getActiveLearner()).toEqual({ id: 'kid-maya', kid: true });
  });

  it('groups each child card: Practice as first, then follow-along buttons, then the manage row', async () => {
    open('/family');
    const maya = await screen.findByRole('listitem', { name: 'Child Maya' });
    const buttons = within(maya).getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName('Practice as Maya');
    const follow = within(maya).getByRole('group', { name: 'Follow Maya' });
    expect(within(follow).getByRole('button', { name: "See Maya's progress" })).toBeInTheDocument();
    expect(within(follow).getByRole('link', { name: 'Report for Maya' })).toBeInTheDocument();
    const manage = within(maya).getByRole('group', { name: 'Manage Maya' });
    for (const name of ['Share Maya', 'Edit Maya', 'Delete Maya']) {
      expect(within(manage).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('adds a child with a name, grade and avatar', async () => {
    const user = userEvent.setup();
    open('/family');
    await user.click(await screen.findByRole('button', { name: '+ Add a child' }));
    await user.type(screen.getByLabelText('First name and last initial (like Ava S.)'), 'Ana S.');
    await user.selectOptions(screen.getByLabelText('Grade'), '4');
    await user.click(screen.getByRole('button', { name: 'Avatar 🐼' }));
    await user.click(screen.getByRole('button', { name: 'Add child' }));
    await waitFor(() => expect(fam.calls.addChild).toEqual([{ display_name: 'Ana S.', avatar: '🐼', grade: 4 }]));
  });

  it('shows the server\'s reason when a name is refused', async () => {
    const user = userEvent.setup();
    fam.impl.addChild = () => {
      const err = new Error('Use a first name and last initial, like Ava S. No emails, links, phone numbers or full last names.');
      err.name = 'ApiError';
      err.status = 400;
      return Promise.reject(err);
    };
    open('/family');
    await user.click(await screen.findByRole('button', { name: '+ Add a child' }));
    await user.type(screen.getByLabelText('First name and last initial (like Ava S.)'), 'a@b.co');
    await user.click(screen.getByRole('button', { name: 'Add child' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('first name and last initial');
  });

  it('asks before deleting and explains the 30 days', async () => {
    const user = userEvent.setup();
    open('/family');
    await user.click(await screen.findByRole('button', { name: 'Delete Leo' }));
    expect(await screen.findByText(/deleted for good after 30 days/)).toBeInTheDocument();
    expect(fam.calls.deleteChild).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(fam.calls.deleteChild).toEqual(['kid-leo']));
  });

  it('sets, changes and removes the PIN', async () => {
    const user = userEvent.setup();
    open('/family');
    await user.type(await screen.findByLabelText('PIN'), '2468');
    await user.click(screen.getByRole('button', { name: 'Set PIN' }));
    await waitFor(() => expect(fam.calls.setPin).toEqual([['2468', undefined]]));

    cleanup();
    fam.data.pin_set = true;
    open('/family');
    await user.type(await screen.findByLabelText('Current PIN'), '2468');
    await user.type(screen.getByLabelText('New PIN'), '1357');
    await user.click(screen.getByRole('button', { name: 'Change PIN' }));
    await waitFor(() => expect(fam.calls.setPin[1]).toEqual(['1357', '2468']));
    expect(screen.getByRole('button', { name: 'Remove PIN' })).toBeDisabled();   // the fields were cleared
    await user.type(screen.getByLabelText('Current PIN'), '2468');
    await user.click(screen.getByRole('button', { name: 'Remove PIN' }));
    await waitFor(() => expect(fam.calls.removePin).toEqual(['2468']));
  });
});
