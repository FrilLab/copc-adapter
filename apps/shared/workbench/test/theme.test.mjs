import assert from "node:assert/strict";
import test from "node:test";
import {
  nextTheme,
  parseThemePreference,
  resolveTheme,
} from "../../theme.ts";

test("parseThemePreference accepts light, dark, and system and falls back to system", () => {
  assert.equal(parseThemePreference("light"), "light");
  assert.equal(parseThemePreference("dark"), "dark");
  assert.equal(parseThemePreference("system"), "system");
  assert.equal(parseThemePreference("high-contrast"), "system");
  assert.equal(parseThemePreference(null), "system");
  assert.equal(parseThemePreference(undefined), "system");
});

test("resolveTheme respects explicit overrides and follows OS preference for system", () => {
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("nextTheme toggles between light and dark", () => {
  assert.equal(nextTheme("light"), "dark");
  assert.equal(nextTheme("dark"), "light");
});
