import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAppDispatch } from '../store';
import { login, register } from './authSlice';

/** Log-in and sign-up share one form; sign-up adds a display name. */
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/account';
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isRegister = mode === 'register';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : '';
    };
    const credentials = { email: field('email'), password: field('password') };
    setPending(true);
    setError(null);
    const result = isRegister
      ? await dispatch(register({ ...credentials, displayName: field('displayName') }))
      : await dispatch(login(credentials));
    setPending(false);
    if (result.meta.requestStatus === 'fulfilled') {
      void navigate(from, { replace: true });
    } else {
      setError((result.payload as string | undefined) ?? 'Something went wrong.');
    }
  }

  return (
    <section className="card narrow" aria-labelledby="form-heading">
      <h1 id="form-heading">{isRegister ? 'Create an account' : 'Log in'}</h1>
      <form onSubmit={(e) => void onSubmit(e)}>
        {isRegister && (
          <label>
            Display name
            <input name="displayName" required maxLength={40} autoComplete="nickname" />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={isRegister ? 8 : undefined}
            maxLength={128}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />
        </label>
        {isRegister && <p className="hint">At least 8 characters.</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p className="switch">
        {isRegister ? (
          <>
            Already have an account? <Link to="/login">Log in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/register">Create an account</Link>
          </>
        )}
      </p>
    </section>
  );
}
