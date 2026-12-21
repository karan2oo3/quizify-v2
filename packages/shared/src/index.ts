// Types shared by the API and the web client.
// Type-only on purpose: both sides import with `import type`, so this package
// needs no build step and never ships runtime code.

export type ServiceStatus = 'up' | 'down';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  services: {
    postgres: ServiceStatus;
    redis: ServiceStatus;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

/** Body of a successful register, login, refresh or `GET /api/me`. */
export interface AuthResponse {
  user: AuthUser;
}

/** Body of every 4xx/5xx response from `/api`. */
export interface ApiError {
  error: string;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Category {
  id: number;
  name: string;
}

export interface CategoriesResponse {
  categories: Category[];
}

/** `POST /api/attempts`. Null means any category or any difficulty. */
export interface StartAttemptRequest {
  categoryId: number | null;
  difficulty: Difficulty | null;
}

/** `POST /api/attempts/:id/finish`: one entry per question, in order; null for a skipped one. */
export interface FinishAttemptRequest {
  answers: (string | null)[];
}

/** A question as the player sees it while playing: no correct answer. */
export interface QuizQuestion {
  position: number;
  question: string;
  choices: string[];
  difficulty: Difficulty;
}

export interface ReviewedQuestion extends QuizQuestion {
  correctAnswer: string;
  chosenAnswer: string | null;
  isCorrect: boolean;
}

interface AttemptBase {
  id: string;
  categoryName: string;
  difficulty: Difficulty | null;
  startedAt: string;
}

export interface InProgressAttempt extends AttemptBase {
  status: 'in_progress';
  questions: QuizQuestion[];
}

export interface FinishedAttempt extends AttemptBase {
  status: 'finished';
  finishedAt: string;
  /** 1 point per correct easy answer, 2 per medium, 3 per hard. */
  score: number;
  correctCount: number;
  questions: ReviewedQuestion[];
}

export type Attempt = InProgressAttempt | FinishedAttempt;

/** Body of start, finish and `GET /api/attempts/:id`. */
export interface AttemptResponse {
  attempt: Attempt;
}

export interface AttemptSummary {
  id: string;
  categoryName: string;
  difficulty: Difficulty | null;
  status: Attempt['status'];
  score: number;
  correctCount: number;
  questionCount: number;
  startedAt: string;
  finishedAt: string | null;
}

/** `GET /api/me/attempts?page=N`, newest first. */
export interface AttemptPage {
  attempts: AttemptSummary[];
  page: number;
  totalPages: number;
}

/** One row of the leaderboard: total points from every finished quiz. */
export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  points: number;
}

/** `GET /api/leaderboard`: the top players, plus the caller's place when signed in. */
export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  me: { rank: number; points: number } | null;
}

/** Socket.IO `leaderboard:update`: the new top of the board after a quiz is scored. */
export interface LeaderboardUpdate {
  entries: LeaderboardEntry[];
}
