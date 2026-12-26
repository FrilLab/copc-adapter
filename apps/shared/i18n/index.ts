import { EN_MESSAGES, type MessageCatalog, type MessageKey } from "./messages/en.ts";
import { JA_MESSAGES } from "./messages/ja.ts";
import { KO_MESSAGES } from "./messages/ko.ts";

export { EN_MESSAGES, KO_MESSAGES, JA_MESSAGES };
export type { MessageCatalog, MessageKey };

export const SUPPORTED_LOCALES = ["en", "ko", "ja"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const LOCALE_LABELS: Readonly<Record<Locale, string>> = {
  en: "English",
  ko: "한국어",
  ja: "日本語",
};

export const DEFAULT_LOCALE_STORAGE_KEY = "frillab-copc-workbench.locale.v1";

const CATALOGS: Readonly<Record<Locale, MessageCatalog>> = {
  en: EN_MESSAGES,
  ko: KO_MESSAGES,
  ja: JA_MESSAGES,
};

/** Parse a locale tag (e.g. "ko", "ko-KR", "ja-JP", "en-US") into a supported Locale. */
export function parseLocale(value: string | null | undefined): Locale | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === "ko" || normalized.startsWith("ko-") || normalized.startsWith("ko_")) {
    return "ko";
  }
  if (normalized === "ja" || normalized.startsWith("ja-") || normalized.startsWith("ja_")) {
    return "ja";
  }
  if (normalized === "en" || normalized.startsWith("en-") || normalized.startsWith("en_")) {
    return "en";
  }
  return undefined;
}

/** Detect the best supported locale from browser language preferences. */
export function detectBrowserLocale(
  languages?: readonly string[] | string,
): Locale {
  if (typeof languages === "string") {
    return parseLocale(languages) ?? "en";
  }
  if (Array.isArray(languages)) {
    for (const candidate of languages) {
      const parsed = parseLocale(candidate);
      if (parsed) return parsed;
    }
  }
  return "en";
}

/** Resolve initial locale using priority: ?lang= query -> stored override -> browser locale -> "en". */
export function resolveInitialLocale(options?: {
  readonly search?: string;
  readonly stored?: string | null;
  readonly browserLanguages?: readonly string[] | string;
}): Locale {
  if (options?.search) {
    try {
      const fromQuery = parseLocale(new URLSearchParams(options.search).get("lang"));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query strings.
    }
  }
  const fromStorage = parseLocale(options?.stored);
  if (fromStorage) return fromStorage;
  return detectBrowserLocale(options?.browserLanguages);
}

export function formatMessage(
  template: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/gu, (match, key: string) =>
    Object.hasOwn(params, key) ? String(params[key]) : match,
  );
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const catalog = CATALOGS[locale] ?? EN_MESSAGES;
  return formatMessage(catalog[key] ?? EN_MESSAGES[key], params);
}

/** Look up a dynamic message key safely, returning undefined when absent. */
export function translateOptional(
  locale: Locale,
  key: string,
  params?: Readonly<Record<string, string | number>>,
): string | undefined {
  const catalog = CATALOGS[locale] ?? EN_MESSAGES;
  if (!Object.hasOwn(catalog, key)) return undefined;
  return formatMessage(catalog[key as MessageKey], params);
}

export type LocaleController = {
  getLocale(): Locale;
  setLocale(locale: Locale): void;
  t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string;
  tOptional(key: string, params?: Readonly<Record<string, string | number>>): string | undefined;
  subscribe(listener: (locale: Locale) => void): () => void;
  destroy(): void;
};

/** Manage active UI locale, <html lang>, localStorage persistence, and live change notifications. */
export function createLocaleController(options?: {
  readonly storageKey?: string;
  readonly onChange?: (locale: Locale) => void;
}): LocaleController {
  const storageKey = options?.storageKey ?? DEFAULT_LOCALE_STORAGE_KEY;
  const listeners = new Set<(locale: Locale) => void>();
  if (options?.onChange) listeners.add(options.onChange);

  const readStored = (): string | null => {
    try {
      return typeof window !== "undefined" ? window.localStorage.getItem(storageKey) : null;
    } catch {
      return null;
    }
  };

  let locale: Locale = resolveInitialLocale({
    search: typeof window !== "undefined" ? window.location.search : "",
    stored: readStored(),
    browserLanguages:
      typeof navigator !== "undefined"
        ? navigator.languages?.length
          ? navigator.languages
          : navigator.language
        : undefined,
  });

  const applyToDocument = (): void => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  };

  applyToDocument();

  return {
    getLocale: () => locale,
    setLocale(next: Locale): void {
      if (locale === next) return;
      locale = next;
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // Storage may be blocked in restricted browser contexts.
      }
      applyToDocument();
      for (const listener of listeners) listener(locale);
    },
    t: (key, params) => translate(locale, key, params),
    tOptional: (key, params) => translateOptional(locale, key, params),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    destroy(): void {
      listeners.clear();
    },
  };
}
