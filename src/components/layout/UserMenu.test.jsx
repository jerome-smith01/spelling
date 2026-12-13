// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';

const auth = { status: 'authenticated', user: { id: 'u1', email: 'dad@example.com', name: 'dad', screen_name: 'Dad' }, logout: vi.fn(), setUser: vi.fn() };
vi.mock('../../hooks/useAuth', () => ({ useAuth: () => auth }));
const updateScreenName = vi.fn();
vi.mock('../../services/apiService', async (orig) => ({ ...(await orig()), updateScreenName: (...a) => updateScreenName(...a) }));

import UserMenu from './UserMenu';
import { ApiError } from '../../services/apiService';

describe('UserMenu: change screen name', () => {
  beforeEach(() => { updateScreenName.mockReset(); auth.setUser.mockReset(); });
  afterEach(cleanup);

  const openDialog = async (user) => {
    render(<UserMenu />);
    await user.click(screen.getByRole('button', { name: /Dad/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Change screen name' }));
    return screen.getByRole('textbox', { name: 'Screen name' });
  };

  it('saves a new screen name and shows it right away', async () => {
    const user = userEvent.setup();
    updateScreenName.mockResolvedValue({ user: { ...auth.user, screen_name: 'Papa' } });
    const box = await openDialog(user);
    expect(box).toHaveValue('Dad');
    await user.clear(box);
    await user.type(box, 'Papa');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateScreenName).toHaveBeenCalledWith('Papa');
    expect(auth.setUser).toHaveBeenCalledWith(expect.objectContaining({ screen_name: 'Papa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says so when the name is taken and lets you try another', async () => {
    const user = userEvent.setup();
    updateScreenName.mockRejectedValueOnce(new ApiError('That screen name is taken. Please pick another one.', 409));
    const box = await openDialog(user);
    await user.clear(box);
    await user.type(box, 'Mom');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/taken/);
    expect(auth.setUser).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('will not save an empty name', async () => {
    const user = userEvent.setup();
    const box = await openDialog(user);
    await user.clear(box);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});
