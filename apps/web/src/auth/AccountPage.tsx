import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAppDispatch, useAppSelector } from '../store';
import { logout } from './authSlice';

export function AccountPage() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function onLogout() {
    setPending(true);
    await dispatch(logout());
    void navigate('/login', { replace: true });
  }

  if (!user) return null;
  return (
    <section className="card narrow" aria-labelledby="account-heading">
      <h1 id="account-heading">Your account</h1>
      <dl>
        <dt>Display name</dt>
        <dd>{user.displayName}</dd>
        <dt>Email</dt>
        <dd>{user.email}</dd>
      </dl>
      <button type="button" onClick={() => void onLogout()} disabled={pending}>
        {pending ? 'Logging out…' : 'Log out'}
      </button>
    </section>
  );
}
