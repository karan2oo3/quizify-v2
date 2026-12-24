import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi, renderApp } from '../test/render';

const ada = { id: 'u1', email: 'ada@example.com', displayName: 'Ada' };
const health = () => [200, { status: 'ok', services: { postgres: 'up', redis: 'up' } }] as const;
const signedOut = () => [401, { error: 'Log in to continue.' }] as const;

describe('account screens', () => {
  it('signs up, then shows the account page', async () => {
    let sent: unknown;
    mockApi({
      'GET /api/me': signedOut,
      'POST /api/auth/register': (body) => {
        sent = body;
        return [201, { user: ada }];
      },
    });
    await renderApp('/register');

    await userEvent.type(screen.getByLabelText('Display name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Pick a round' })).toBeInTheDocument();
    expect(sent).toEqual({
      email: 'ada@example.com',
      password: 'correct horse',
      displayName: 'Ada',
    });
  });

  it('shows the server error when login fails', async () => {
    mockApi({
      'GET /api/me': signedOut,
      'POST /api/auth/login': () => [401, { error: 'Email or password is incorrect.' }],
    });
    await renderApp('/login');

    await userEvent.type(screen.getByLabelText('Email'), 'ada@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });

  it('sends a signed-out visitor from /account to log in', async () => {
    mockApi({ 'GET /api/me': signedOut, 'POST /api/auth/refresh': signedOut });
    await renderApp('/account');

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('logs out and returns to the login page', async () => {
    const fetch = mockApi({
      'GET /api/me': () => [200, { user: ada }],
      'POST /api/auth/logout': () => [204],
      'GET /health': health,
    });
    await renderApp('/account');

    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });

  it('deletes the account only with the right password', async () => {
    const fetch = mockApi({
      'GET /api/me': () => [200, { user: ada }],
      'DELETE /api/me': (body) =>
        (body as { password: string }).password === 'right password'
          ? [204]
          : [403, { error: 'Password is incorrect.' }],
      'GET /health': health,
    });
    const store = await renderApp('/account');
    const password = await screen.findByLabelText('Password');
    const remove = screen.getByRole('button', { name: 'Delete account' });

    await userEvent.type(password, 'wrong password');
    await userEvent.click(remove);
    expect(await screen.findByRole('alert')).toHaveTextContent('Password is incorrect.');
    expect(store.getState().auth.status).toBe('signedIn');

    await userEvent.clear(password);
    await userEvent.type(password, 'right password');
    await userEvent.click(remove);
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('guest');
    expect(fetch).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ method: 'DELETE', body: '{"password":"right password"}' }),
    );
  });

  it('refreshes an expired access token and keeps the visitor signed in', async () => {
    let refreshed = false;
    mockApi({
      'GET /api/me': () => (refreshed ? [200, { user: ada }] : signedOut()),
      'POST /api/auth/refresh': () => {
        refreshed = true;
        return [200, { user: ada }];
      },
    });
    const store = await renderApp('/account');

    expect(store.getState().auth.status).toBe('signedIn');
    expect(await screen.findByText('ada@example.com')).toBeInTheDocument();
  });

  it('sends a signed-in visitor from /login to the play page', async () => {
    mockApi({ 'GET /api/me': () => [200, { user: ada }] });
    await renderApp('/login');

    expect(await screen.findByRole('heading', { name: 'Pick a round' })).toBeInTheDocument();
  });
});
