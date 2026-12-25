import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { loadSession } from './auth/authSlice';
import { makeStore } from './store';

describe('waking notice', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('explains a slow first load, then goes away once the server answers', async () => {
    vi.useFakeTimers();
    let answer: (res: Response) => void = () => {};
    const signedOut = () =>
      new Response(JSON.stringify({ error: 'Log in to continue.' }), { status: 401 });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      if (input === '/api/me') return new Promise<Response>((resolve) => (answer = resolve));
      if (input === '/api/auth/refresh') return Promise.resolve(signedOut());
      return new Promise<Response>(() => {}); // /health stays pending, like a sleeping server
    });
    const store = makeStore();
    const session = store.dispatch(loadSession());
    render(
      <Provider store={store}>
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.queryByText(/Waking the server/)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('status')).toHaveTextContent(/Waking the server/);

    await act(async () => {
      answer(signedOut());
      await session;
    });
    expect(screen.queryByText(/Waking the server/)).not.toBeInTheDocument();
  });
});
