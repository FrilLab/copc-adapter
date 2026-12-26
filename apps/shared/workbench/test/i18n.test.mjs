import assert from "node:assert/strict";
import test from "node:test";
import {
  detectBrowserLocale,
  EN_MESSAGES,
  formatMessage,
  JA_MESSAGES,
  KO_MESSAGES,
  parseLocale,
  resolveInitialLocale,
  translate,
} from "../../i18n/index.ts";

test("parseLocale normalizes supported BCP 47 language tags", () => {
  assert.equal(parseLocale("en"), "en");
  assert.equal(parseLocale("en-US"), "en");
  assert.equal(parseLocale("ko"), "ko");
  assert.equal(parseLocale("ko-KR"), "ko");
  assert.equal(parseLocale("ja"), "ja");
  assert.equal(parseLocale("ja-JP"), "ja");
  assert.equal(parseLocale("fr-FR"), undefined);
  assert.equal(parseLocale(""), undefined);
  assert.equal(parseLocale(null), undefined);
});

test("detectBrowserLocale picks the first supported browser preference", () => {
  assert.equal(detectBrowserLocale(["fr-FR", "ko-KR", "en-US"]), "ko");
  assert.equal(detectBrowserLocale(["ja-JP", "en-US"]), "ja");
  assert.equal(detectBrowserLocale(["de-DE"]), "en");
  assert.equal(detectBrowserLocale("ko-KR"), "ko");
});

test("resolveInitialLocale prioritizes query param over storage over browser language", () => {
  assert.equal(
    resolveInitialLocale({
      search: "?lang=ja",
      stored: "ko",
      browserLanguages: ["en-US"],
    }),
    "ja",
  );
  assert.equal(
    resolveInitialLocale({
      search: "",
      stored: "ko",
      browserLanguages: ["ja-JP"],
    }),
    "ko",
  );
  assert.equal(
    resolveInitialLocale({
      search: "?lang=invalid",
      stored: null,
      browserLanguages: ["ja-JP"],
    }),
    "ja",
  );
});

test("formatMessage and translate interpolate named placeholders cleanly", () => {
  assert.equal(formatMessage("Loaded {name}", { name: "autzen.copc.laz" }), "Loaded autzen.copc.laz");
  assert.equal(translate("ko", "status.loaded", { name: "autzen.copc.laz" }), "autzen.copc.laz 로드 완료");
  assert.equal(translate("ja", "status.loaded", { name: "autzen.copc.laz" }), "autzen.copc.laz を読み込みました");
});

test("EN, KO, and JA message catalogs have identical non-empty key coverage", () => {
  const enKeys = Object.keys(EN_MESSAGES).sort();
  const koKeys = Object.keys(KO_MESSAGES).sort();
  const jaKeys = Object.keys(JA_MESSAGES).sort();
  assert.deepEqual(koKeys, enKeys);
  assert.deepEqual(jaKeys, enKeys);
  for (const key of enKeys) {
    assert.ok(EN_MESSAGES[key].trim().length > 0, `Empty EN message for ${key}`);
    assert.ok(KO_MESSAGES[key].trim().length > 0, `Empty KO message for ${key}`);
    assert.ok(JA_MESSAGES[key].trim().length > 0, `Empty JA message for ${key}`);
  }
});
