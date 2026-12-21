import type { HealthResponse } from '@quizify/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ServiceStatus } from './ServiceStatus';

function mockFetch(body: HealthResponse, status = 200) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

describe('ServiceStatus', () => {
  it('shows each service status from /health', async () => {
    mockFetch({ status: 'ok', services: { postgres: 'up', redis: 'up' } });

    render(<ServiceStatus />);

    expect(await screen.findByText('API: ok')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL: up')).toBeInTheDocument();
    expect(screen.getByText('Redis: up')).toBeInTheDocument();
  });

  it('still renders the body of a 503 degraded response', async () => {
    mockFetch({ status: 'degraded', services: { postgres: 'up', redis: 'down' } }, 503);

    render(<ServiceStatus />);

    expect(await screen.findByText('API: degraded')).toBeInTheDocument();
    expect(screen.getByText('Redis: down')).toBeInTheDocument();
  });

  it('shows an alert when the API cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<ServiceStatus />);

    expect(await screen.findByRole('alert')).toHaveTextContent('API unreachable');
  });
});
