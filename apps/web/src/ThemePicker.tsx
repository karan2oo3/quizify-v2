import { useEffect, useState } from 'react';

export const THEMES = {
  system: 'Match system',
  dark: 'Dark',
  light: 'Light',
  midnight: 'Midnight',
  contrast: 'High contrast',
} as const;
export type Theme = keyof typeof THEMES;

// index.html reads the same key before first paint, so keep the two in step.
export const THEME_KEY = 'quizify-theme';
const LIGHT = '(prefers-color-scheme: light)';

function prefersLight(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(LIGHT).matches;
}

export function storedTheme(): Theme {
  const value = localStorage.getItem(THEME_KEY);
  return value !== null && value in THEMES ? (value as Theme) : 'system';
}

/** Sets `data-theme` on <html>; "system" resolves to light or dark from the OS setting. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme =
    theme === 'system' ? (prefersLight() ? 'light' : 'dark') : theme;
}

export function ThemePicker() {
  const [theme, setTheme] = useState(storedTheme);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(LIGHT);
    const follow = () => applyTheme('system');
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, [theme]);

  return (
    <label className="theme-picker">
      Theme
      <select
        value={theme}
        onChange={(e) => {
          const next = e.target.value as Theme;
          localStorage.setItem(THEME_KEY, next);
          setTheme(next);
        }}
      >
        {Object.entries(THEMES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
