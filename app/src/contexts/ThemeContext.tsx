import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AppThemeMode, EffectiveTheme } from '../core/settings/types';

interface ThemeContextType {
  theme: AppThemeMode;
  setTheme: (theme: AppThemeMode) => void;
  effectiveTheme: EffectiveTheme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const THEME_STORAGE_KEY = 'my-shinlapedia:theme';

function readInitialTheme(): AppThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'sepia' || saved === 'system') {
      return saved;
    }
    // M1 互換: 旧 'paper' は 'sepia'（生成り紙面）へ移行
    if (saved === 'paper') {
      return 'sepia';
    }
  } catch {
    // 無視
  }
  return 'system';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<AppThemeMode>(readInitialTheme);
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>('dark');

  const setTheme = useCallback((next: AppThemeMode) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // 無視
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const cycle: AppThemeMode[] = ['dark', 'light', 'sepia', 'system'];
    setThemeState((prev) => {
      const next = cycle[(cycle.indexOf(prev) + 1) % cycle.length];
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // 無視
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const applyTheme = () => {
      const root = document.documentElement;
      let calculated: EffectiveTheme = 'dark';
      if (theme === 'system') {
        const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
        calculated = prefersLight ? 'light' : 'dark';
        root.dataset.theme = calculated;
      } else {
        calculated = theme;
        root.dataset.theme = theme;
      }
      setEffectiveTheme(calculated);
    };

    applyTheme();
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    const handleChange = () => {
      if (theme === 'system') {
        applyTheme();
      }
    };
    mq?.addEventListener('change', handleChange);
    return () => mq?.removeEventListener('change', handleChange);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, effectiveTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextType {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
