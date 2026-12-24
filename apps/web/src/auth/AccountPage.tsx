import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useAppDispatch, useAppSelector } from '../store';
import { deleteAccount, logout } from './authSlice';

export function AccountPage() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onLogout() {
    setPending(true);
    await dispatch(logout());
    void navigate('/login', { replace: true });
  }

  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password') as string;
    setDeleting(true);
    setDeleteError(null);
    const result = await dispatch(deleteAccount(password));
    if (deleteAccount.fulfilled.match(result)) {
      void navigate('/register', { replace: true });
      return;
    }
    setDeleteError(result.payload ?? 'Could not delete the account.');
    setDeleting(false);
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

      <form className="delete-account" onSubmit={(e) => void onDelete(e)}>
        <h2>Delete account</h2>
        <p className="hint">Removes your account, quiz history and leaderboard place for good.</p>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
          />
        </label>
        {deleteError && (
          <p role="alert" className="error">
            {deleteError}
          </p>
        )}
        <button type="submit" className="secondary" disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete account'}
        </button>
      </form>
    </section>
  );
}
