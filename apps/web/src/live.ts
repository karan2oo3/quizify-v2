import type { LeaderboardUpdate } from '@quizify/shared';
import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/** Calls back on every leaderboard push from the API. One shared connection; returns an unsubscribe. */
export function onLeaderboardUpdate(callback: (update: LeaderboardUpdate) => void): () => void {
  socket ??= io();
  socket.on('leaderboard:update', callback);
  return () => {
    socket?.off('leaderboard:update', callback);
  };
}
