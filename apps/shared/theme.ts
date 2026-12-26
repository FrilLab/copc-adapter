export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const DEFAULT_THEME_STORAGE_KEY = "frillab-copc-workbench.theme.v1";

export const THEME_META_COLORS: Readonly<Record<ResolvedTheme, string>> = {
  light: "#ffffff",
  dark: "#171717",
};

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  if (value === "light" || value === "dark" || value === "system") return value;
  return "system";
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "light" || preference === "dark") return preference;
  return systemPrefersDark ? "dark" : "light";
}

export function nextTheme(currentResolved: ResolvedTheme): ResolvedTheme {
  return currentResolved === "dark" ? "light" : "dark";
}

export type ThemeController = {
  getPreference(): ThemePreference;
  getResolvedTheme(): ResolvedTheme;
  setPreference(preference: ThemePreference): ResolvedTheme;
  toggle(): ResolvedTheme;
  destroy(): void;
};

/**
 * Manage Light/Dark theme state on the document root.
 * Defaults to the OS/browser preference and persists explicit overrides.
 */
export function createThemeController(options?: {
  readonly storageKey?: string;
  readonly onChange?: (resolved: ResolvedTheme, preference: ThemePreference) => void;
}): ThemeController {
  const storageKey = options?.storageKey ?? DEFAULT_THEME_STORAGE_KEY;
  const mediaQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : undefined;

  const readStoredPreference = (): ThemePreference => {
    try {
      return parseThemePreference(window.localStorage.getItem(storageKey));
    } catch {
      return "system";
    }
  };

  let preference: ThemePreference = readStoredPreference();
  let resolved: ResolvedTheme = resolveTheme(preference, mediaQuery?.matches ?? false);

  const applyToDocument = (): void => {
    resolved = resolveTheme(preference, mediaQuery?.matches ?? false);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = resolved;
      document.documentElement.dataset.themePreference = preference;
      document.documentElement.style.colorScheme = resolved;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = THEME_META_COLORS[resolved];
    }
    options?.onChange?.(resolved, preference);
  };

  const onSystemThemeChange = (): void => {
    if (preference === "system") applyToDocument();
  };

  mediaQuery?.addEventListener("change", onSystemThemeChange);
  applyToDocument();

  return {
    getPreference: () => preference,
    getResolvedTheme: () => resolved,
    setPreference(next: ThemePreference): ResolvedTheme {
      preference = next;
      try {
        if (next === "system") window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, next);
      } catch {
        // Storage may be blocked in restricted browser contexts.
      }
      applyToDocument();
      return resolved;
    },
    toggle(): ResolvedTheme {
      return this.setPreference(nextTheme(resolved));
    },
    destroy(): void {
      mediaQuery?.removeEventListener("change", onSystemThemeChange);
    },
  };
}
