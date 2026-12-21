import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';
import { loadSession } from '../auth/authSlice';
import { makeStore } from '../store';

type Handler = (body: unknown) => readonly [status: number, body?: unknown];

/** Fakes `fetch` with one handler per "METHOD /path"; unknown routes answer 404. */
export function mockApi(routes: Record<string, Handler>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    // The app always calls fetch with a path string.
    const key = `${init?.method ?? 'GET'} ${input as string}`;
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const [status, json] = routes[key]?.(body) ?? [404, { error: 'Not found.' }];
    return Promise.resolve(
      new Response(json === undefined ? null : JSON.stringify(json), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
}

/** Renders the whole app at `path`, after the session check the real entry point does. */
export async function renderApp(path: string) {
  const store = makeStore();
  await store.dispatch(loadSession());
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </Provider>,
  );
  return store;
}
