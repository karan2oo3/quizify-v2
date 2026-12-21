import type { HealthResponse } from '@quizify/shared';
import { useEffect, useState } from 'react';

type State = { kind: 'loading' } | { kind: 'ready'; health: HealthResponse } | { kind: 'error' };

/** Shows whether the API and its databases are reachable, from `GET /health`. */
export function ServiceStatus() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/health', { signal: controller.signal })
      .then(async (res) => {
        // /health answers 503 with a JSON body when a service is down, so read it either way.
        const health = (await res.json()) as HealthResponse;
        setState({ kind: 'ready', health });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error(error);
          setState({ kind: 'error' });
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="status-heading" className="status">
      <h2 id="status-heading">Service status</h2>
      {state.kind === 'loading' && <p>Checking API…</p>}
      {state.kind === 'error' && <p role="alert">API unreachable</p>}
      {state.kind === 'ready' && (
        <ul aria-label="Service status">
          <li>API: {state.health.status}</li>
          <li>PostgreSQL: {state.health.services.postgres}</li>
          <li>Redis: {state.health.services.redis}</li>
        </ul>
      )}
    </section>
  );
}
