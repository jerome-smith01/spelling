// @vitest-environment jsdom
// Family page: a parent connects the child's game (Vocab's Construction) to the Family Bank with the 6-digit code the game shows.
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';

const h = vi.hoisted(() => ({ learners: [], calls: {}, bank: { enabled: true }, pairErr: null, activity: {} }));
const note = (name, ...a) => { (h.calls[name] ||= []).push(a); };
const apiErr = (status, message) => { const e = new Error(message); e.name = 'ApiError'; e.status = status; return e; };

vi.mock('./services/apiService', async (importOriginal) => ({
  ...(await importOriginal()),
  getMe: () => Promise.resolve({ id: 'u1', email: 'p@example.com', name: 'Pat' })
}));
vi.mock('./services/familyApi', async (importOriginal) => ({
  ...(await importOriginal()),
  getFamily: () => Promise.resolve({ learners: h.learners, pin_set: false, max_children: 8, avatars: ['🐼'] }),
  getOverview: () => Promise.resolve({ learners: [] }),
  listInvites: () => Promise.resolve([]),
  getAccess: () => Promise.resolve([]),
  getBankStatus: () => (h.bank instanceof Error ? Promise.reject(h.bank) : Promise.resolve(h.bank)),
  getGameActivity: (learnerId) => Promise.resolve(h.activity[learnerId] ?? { linked: false, practice: [] }),
  pairGame: (learnerId, code) => { note('pair', learnerId, code); return h.pairErr ? Promise.reject(h.pairErr) : Promise.resolve({ ok: true }); }
}));

import App from './App';
import { setActiveLearner } from './services/activeLearner';

const ME = { id: 'u1', kind: 'self', role: 'self', display_name: '', avatar: null, grade: 3, can_assign: true, can_view_reports: true };
const OWN = { id: 'kid-maya', kind: 'managed', role: 'owner', display_name: 'Maya', avatar: '🐼', grade: 2, can_assign: true, can_view_reports: true };
const SHARED_PARENT = { id: 'kid-leo', kind: 'managed', role: 'guardian', display_name: 'Leo', avatar: '🦊', grade: 3, can_assign: true, can_view_reports: true };
const TEACHER = { id: 'kid-zed', kind: 'managed', role: 'teacher', display_name: 'Zed', avatar: '🐸', grade: 1, can_assign: true, can_view_reports: true };

const open = () => render(<MemoryRouter initialEntries={['/family']}><App /></MemoryRouter>);
const cardOf = async (name) => screen.findByRole('listitem', { name: `Child ${name}` });

beforeEach(() => {
  localStorage.clear();
  setActiveLearner({ id: null });
  h.calls = {};
  h.learners = [ME, OWN, SHARED_PARENT, TEACHER];
  h.bank = { enabled: true };
  h.pairErr = null;
  h.activity = {};
  window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('[]', { status: 200 }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Connect the game (Family Bank)', () => {
  it('parents (owner or second parent) see Connect game on the child; a teacher does not', async () => {
    open();
    expect(await within(await cardOf('Maya')).findByRole('button', { name: 'Connect the game for Maya' })).toBeInTheDocument();
    expect(within(await cardOf('Leo')).getByRole('button', { name: 'Connect the game for Leo' })).toBeInTheDocument();
    expect(within(await cardOf('Zed')).queryByRole('button', { name: /Connect the game/ })).not.toBeInTheDocument();
  });

  it('is hidden while the bank is off (production today) or cannot be reached', async () => {
    h.bank = { enabled: false };
    open();
    await cardOf('Maya');
    expect(screen.queryByRole('button', { name: /Connect the game/ })).not.toBeInTheDocument();
    cleanup();
    h.bank = apiErr(404, 'Not found');
    open();
    await cardOf('Maya');
    expect(screen.queryByRole('button', { name: /Connect the game/ })).not.toBeInTheDocument();
  });

  it('a connected game shows on that child with this week\'s practice; others show nothing', async () => {
    const at = new Date().toISOString();
    h.activity = { 'kid-maya': { linked: true, practice: [
      { word: 'unload', first_try: true, at }, { word: 'unload', first_try: true, at }, { word: 'wheel', first_try: false, at }
    ] } };
    open();
    const card = await within(await cardOf('Maya')).findByRole('region', { name: 'Practice in the game' });
    expect(card).toHaveTextContent('Connected');
    expect(card).toHaveTextContent('This week: 2 words, practiced 3 times');
    expect(card).toHaveTextContent('Right on the first try: 67%');
    expect(within(await cardOf('Leo')).queryByRole('region', { name: 'Practice in the game' })).not.toBeInTheDocument();
  });

  it('takes the 6-digit code, sends it for that child, and says it worked', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await within(await cardOf('Leo')).findByRole('button', { name: 'Connect the game for Leo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Connect the game for Leo' });
    const connect = within(dialog).getByRole('button', { name: 'Connect' });
    expect(connect).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Code on the game'), '76a2 356');   // spaces and stray letters are dropped
    expect(within(dialog).getByLabelText('Code on the game')).toHaveValue('762356');
    await user.click(connect);
    await waitFor(() => expect(h.calls.pair).toEqual([['kid-leo', '762356']]));
    expect(await within(dialog).findByRole('status')).toHaveTextContent("Connected. Leo's game is linked");
  });

  it('a wrong code shows the reason and lets them try again', async () => {
    const user = userEvent.setup();
    h.pairErr = apiErr(404, 'That code did not work. Check the number on the game.');
    open();
    await user.click(await within(await cardOf('Maya')).findByRole('button', { name: 'Connect the game for Maya' }));
    const dialog = await screen.findByRole('dialog', { name: 'Connect the game for Maya' });
    await user.type(within(dialog).getByLabelText('Code on the game'), '000000');
    await user.click(within(dialog).getByRole('button', { name: 'Connect' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('That code did not work');
    expect(within(dialog).getByRole('button', { name: 'Connect' })).toBeEnabled();
  });
});
