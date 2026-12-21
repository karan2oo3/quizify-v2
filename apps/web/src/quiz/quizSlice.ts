import type { InProgressAttempt } from '@quizify/shared';
import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** The quiz being played: questions from the API and the player's answers so far. */
export interface QuizState {
  attempt: InProgressAttempt | null;
  answers: (string | null)[];
  current: number;
}

const initialState: QuizState = { attempt: null, answers: [], current: 0 };

export const quizSlice = createSlice({
  name: 'quiz',
  initialState,
  reducers: {
    started(state, { payload }: PayloadAction<InProgressAttempt>) {
      state.attempt = payload;
      state.answers = payload.questions.map(() => null);
      state.current = 0;
    },
    answered(state, { payload }: PayloadAction<{ index: number; choice: string }>) {
      state.answers[payload.index] = payload.choice;
    },
    moved(state, { payload }: PayloadAction<number>) {
      const last = (state.attempt?.questions.length ?? 1) - 1;
      state.current = Math.min(Math.max(payload, 0), last);
    },
    cleared: () => initialState,
  },
});

export const { started, answered, moved, cleared } = quizSlice.actions;
