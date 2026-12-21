import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// No Socket.IO server in unit tests: leaderboard pushes are a no-op.
vi.mock('../live', () => ({ onLeaderboardUpdate: () => () => {} }));
