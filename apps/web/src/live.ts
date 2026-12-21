import type { LeaderboardUpdate } from '@quizify/shared';
import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/** Calls back on every leaderboard push from the API. One shared connection; returns an unsubscribe. */
export function onLeaderboardUpdate(callback: (update: LeaderboardUpdate) => void): () => void {
  // Production connects straight to the API host: the Vercel proxy in front of /api cannot carry WebSockets.
  socket ??= io(import.meta.env.VITE_SOCKET_URL || undefined);
  socket.on('leaderboard:update', callback);
  return () => {
    socket?.off('leaderboard:update', callback);
  };
}
