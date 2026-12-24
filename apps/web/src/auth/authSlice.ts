import type { AuthResponse, AuthUser } from '@quizify/shared';
import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { ApiRequestError, api, errorMessage } from '../api';

export interface AuthState {
  /** `unknown` until the first `GET /api/me` answers. */
  status: 'unknown' | 'guest' | 'signedIn';
  user: AuthUser | null;
}

const initialState: AuthState = { status: 'unknown', user: null };

export const loadSession = createAsyncThunk('auth/load', async () => {
  try {
    return (await api<AuthResponse>('/api/me')).user;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) return null;
    throw error;
  }
});

export interface Credentials {
  email: string;
  password: string;
}

export const login = createAsyncThunk<AuthUser, Credentials, { rejectValue: string }>(
  'auth/login',
  async (credentials, { rejectWithValue }) => {
    try {
      return (await api<AuthResponse>('/api/auth/login', credentials)).user;
    } catch (error) {
      return rejectWithValue(errorMessage(error));
    }
  },
);

export const register = createAsyncThunk<
  AuthUser,
  Credentials & { displayName: string },
  { rejectValue: string }
>('auth/register', async (fields, { rejectWithValue }) => {
  try {
    return (await api<AuthResponse>('/api/auth/register', fields)).user;
  } catch (error) {
    return rejectWithValue(errorMessage(error));
  }
});

export const logout = createAsyncThunk('auth/logout', async () => {
  await api<void>('/api/auth/logout', {});
});

/** Deletes the signed-in account after checking its password; rejects with a message to show. */
export const deleteAccount = createAsyncThunk<void, string, { rejectValue: string }>(
  'auth/delete',
  async (password, { rejectWithValue }) => {
    try {
      await api<void>('/api/me', { password }, 'DELETE');
    } catch (error) {
      return rejectWithValue(errorMessage(error));
    }
  },
);

const signedIn = (state: AuthState, user: AuthUser) => {
  state.status = 'signedIn';
  state.user = user;
};
const signedOut = (state: AuthState) => {
  state.status = 'guest';
  state.user = null;
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loadSession.fulfilled, (state, { payload }) =>
        payload ? signedIn(state, payload) : signedOut(state),
      )
      // Server unreachable on startup: treat as signed out; protected pages send people to log in.
      .addCase(loadSession.rejected, signedOut)
      .addCase(login.fulfilled, (state, { payload }) => signedIn(state, payload))
      .addCase(register.fulfilled, (state, { payload }) => signedIn(state, payload))
      // Signed out locally even if the request failed; the cookies expire on their own.
      .addCase(logout.fulfilled, signedOut)
      .addCase(logout.rejected, signedOut)
      .addCase(deleteAccount.fulfilled, signedOut);
  },
});
