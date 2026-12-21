import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAppSelector } from '../store';

/** Renders its children only when signed in; otherwise sends the visitor to log in and back. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAppSelector((s) => s.auth.status);
  const location = useLocation();
  if (status === 'unknown') return <p>Loading…</p>;
  if (status === 'guest')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

/** For log-in and sign-up: a signed-in visitor goes straight to their account. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const status = useAppSelector((s) => s.auth.status);
  if (status === 'unknown') return <p>Loading…</p>;
  if (status === 'signedIn') return <Navigate to="/account" replace />;
  return children;
}
