import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router';
import { AccountPage } from './auth/AccountPage';
import { AuthForm } from './auth/AuthForm';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { AttemptPage } from './quiz/AttemptPage';
import { HistoryPage } from './quiz/HistoryPage';
import { QuizPage } from './quiz/QuizPage';
import { Pips } from './quiz/Pips';
import { ServiceStatus } from './ServiceStatus';
import { ThemePicker } from './ThemePicker';
import { useAppSelector } from './store';

/** The landing page for visitors; signed-in players get the play page at `/` instead. */
function Home() {
  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="hero-copy">
        <h1 id="hero-heading">Ten questions a round. The server keeps score.</h1>
        <p className="lede">
          Pick a category and difficulty from Open Trivia DB. Your answers are checked on the
          server, the right ones stay hidden until you finish, and every point counts on a live
          leaderboard.
        </p>
        <div className="row">
          <Link to="/register" className="button">
            Create an account
          </Link>
          <Link to="/login">Log in</Link>
        </div>
      </div>
      <SampleCard />
    </section>
  );
}

/** A still of the question card, so the home page shows what playing looks like. */
function SampleCard() {
  return (
    <div className="sample" role="img" aria-label="Example question card">
      <div className="question-card">
        <div className="play-meta">
          <span>Science: Computers</span>
          <span className="mono">04 / 10</span>
        </div>
        <Pips
          label=""
          states={['done', 'done', 'done', 'current', ...Array<'empty'>(6).fill('empty')]}
        />
        <p className="sample-q">In computing, how many bits are in a nibble?</p>
        <div className="choices">
          {['2', '4', '8', '16'].map((c, i) => (
            <span key={c} className={`choice${c === '4' ? ' picked' : ''}`} data-key={'ABCD'[i]}>
              {c}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The API's free host sleeps when idle; say so if the first session check is slow. */
function Waking() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p role="status" className="waking">
      {slow &&
        'Waking the server. It sleeps when nobody has played for a while, so this can take about 30 seconds.'}
    </p>
  );
}

export function App() {
  const { status, user } = useAppSelector((s) => s.auth);
  return (
    <>
      <header className="site-header shell">
        <Link to="/" className="brand">
          Quizify
        </Link>
        <nav aria-label="Main">
          {status === 'signedIn' ? (
            <>
              <NavLink to="/" end>
                Play
              </NavLink>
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
      <main className="shell">
        {status === 'unknown' && <Waking />}
        <Routes>
          <Route
            path="/"
            element={status === 'signedIn' ? <QuizPage /> : status === 'guest' ? <Home /> : null}
          />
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
              <section className="card narrow">
                <h1>Page not found</h1>
                <Link to="/">Go home</Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="site-footer shell">
        <span>
          Questions from <a href="https://opentdb.com">Open Trivia DB</a>, CC BY-SA 4.0
        </span>
        <ThemePicker />
        <ServiceStatus />
      </footer>
    </>
  );
}
