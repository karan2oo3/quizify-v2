import { Link, NavLink, Route, Routes } from 'react-router';
import { AccountPage } from './auth/AccountPage';
import { AuthForm } from './auth/AuthForm';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { AttemptPage } from './quiz/AttemptPage';
import { HistoryPage } from './quiz/HistoryPage';
import { QuizPage } from './quiz/QuizPage';
import { ServiceStatus } from './ServiceStatus';
import { useAppSelector } from './store';

function Home() {
  const user = useAppSelector((s) => s.auth.user);
  return (
    <>
      <section className="card">
        <h1>{user ? `Welcome back, ${user.displayName}` : 'Quizify'}</h1>
        <p>
          Ten-question quizzes from Open Trivia DB, scored by the server. The live leaderboard is
          coming next.
        </p>
        {user ? (
          <p>
            <Link to="/quiz" className="button">
              Start a quiz
            </Link>
          </p>
        ) : (
          <p>
            <Link to="/register">Create an account</Link> or <Link to="/login">log in</Link>.
          </p>
        )}
      </section>
      <ServiceStatus />
    </>
  );
}

export function App() {
  const { status, user } = useAppSelector((s) => s.auth);
  return (
    <>
      <header className="site-header">
        <Link to="/" className="brand">
          Quizify
        </Link>
        <nav aria-label="Main">
          {status === 'signedIn' ? (
            <>
              <NavLink to="/quiz">Play</NavLink>
              <NavLink to="/history">History</NavLink>
              <NavLink to="/account">{user?.displayName}</NavLink>
            </>
          ) : (
            status === 'guest' && (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/register">Sign up</NavLink>
              </>
            )
          )}
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="/login"
            element={
              <GuestOnly>
                <AuthForm mode="login" />
              </GuestOnly>
            }
          />
          <Route
            path="/register"
            element={
              <GuestOnly>
                <AuthForm mode="register" />
              </GuestOnly>
            }
          />
          <Route
            path="/account"
            element={
              <RequireAuth>
                <AccountPage />
              </RequireAuth>
            }
          />
          <Route
            path="/quiz"
            element={
              <RequireAuth>
                <QuizPage />
              </RequireAuth>
            }
          />
          <Route
            path="/attempts/:id"
            element={
              <RequireAuth>
                <AttemptPage />
              </RequireAuth>
            }
          />
          <Route
            path="/history"
            element={
              <RequireAuth>
                <HistoryPage />
              </RequireAuth>
            }
          />
          <Route
            path="*"
            element={
              <section className="card">
                <h1>Page not found</h1>
                <Link to="/">Go home</Link>
              </section>
            }
          />
        </Routes>
      </main>
    </>
  );
}
