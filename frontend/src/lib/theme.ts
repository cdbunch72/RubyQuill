import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "dark" | "sepia" | "light";

export const THEME_STORAGE_KEY = "rq_theme";

export const THEME_MODES: {
  id: ThemeMode;
  label: string;
  title: string;
}[] = [
  { id: "dark", label: "Dark", title: "Dark UI + dark editor page" },
  {
    id: "sepia",
    label: "Sepia",
    title: "Dark UI + cream editor page",
  },
  { id: "light", label: "Light", title: "Light UI + parchment editor page" },
];

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function isThemeMode(v: unknown): v is ThemeMode {
  return v === "dark" || v === "sepia" || v === "light";
}

export function getStoredTheme(): ThemeMode | null {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function resolveInitialTheme(): ThemeMode {
  const stored = getStoredTheme();
  if (stored) return stored;
  if (typeof window !== "undefined" && window.matchMedia) {
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  }
  return "light";
}

export function getAppliedTheme(): ThemeMode {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.dataset.theme;
  return isThemeMode(attr) ? attr : resolveInitialTheme();
}

export function applyTheme(mode: ThemeMode, persist = true): void {
  document.documentElement.dataset.theme = mode;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      /* ignore quota / private mode */
    }
  }
  notify();
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React hook for current theme + setter. */
export function useTheme(): [ThemeMode, (mode: ThemeMode) => void] {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getAppliedTheme,
    () => "light" as ThemeMode
  );
  const setTheme = useCallback((mode: ThemeMode) => {
    applyTheme(mode);
  }, []);
  return [theme, setTheme];
}

/** Ensure theme is applied once on client mount (after FOUC script). */
export function useThemeBoot(): void {
  useEffect(() => {
    const stored = getStoredTheme();
    // Only persist when the user has already chosen; OS default stays ephemeral.
    applyTheme(resolveInitialTheme(), Boolean(stored));
  }, []);
}
