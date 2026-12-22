import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, ThemePicker } from './ThemePicker';

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('ThemePicker', () => {
  it.each([
    [true, 'light'],
    [false, 'dark'],
  ])('matches the system by default (OS prefers light: %s)', (light, expected) => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: light,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);

    render(<ThemePicker />);

    expect(screen.getByLabelText('Theme')).toHaveValue('system');
    expect(document.documentElement.dataset.theme).toBe(expected);
  });

  it('applies and remembers a picked theme', () => {
    render(<ThemePicker />);

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'midnight' } });

    expect(document.documentElement.dataset.theme).toBe('midnight');
    expect(localStorage.getItem(THEME_KEY)).toBe('midnight');
  });

  it('restores the saved theme and ignores unknown values', () => {
    localStorage.setItem(THEME_KEY, 'contrast');
    const { unmount } = render(<ThemePicker />);
    expect(document.documentElement.dataset.theme).toBe('contrast');
    unmount();

    localStorage.setItem(THEME_KEY, 'neon');
    render(<ThemePicker />);
    expect(screen.getByLabelText('Theme')).toHaveValue('system');
  });
});
