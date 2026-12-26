import { expect, test } from "@playwright/test";

const themeStorageKey = "frillab-copc-workbench.theme.v1";
const localeStorageKey = "frillab-copc-workbench.locale.v1";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Range",
  "access-control-expose-headers": "Content-Range, Content-Length",
};

function makeCopcProbeBody(): Buffer {
  const bytes = Buffer.alloc(1024);
  bytes.write("LASF", 0, "ascii");
  bytes.writeUInt16LE(375, 94);
  bytes.writeUInt32LE(589, 96);
  bytes.writeUInt32LE(1, 100);
  bytes.write("copc", 377, "ascii");
  bytes.writeUInt16LE(1, 393);
  bytes.writeUInt16LE(160, 395);
  return bytes;
}

test("enables one-click Load source without a multi-step Getting Started card", async ({
  page,
}) => {
  await page.goto("./");

  await expect(page.locator("#quick-start-content")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Probe source" })).toBeEnabled();
  await expect(page.locator("#custom-url-group")).toBeHidden();

  await page.locator("#remote-source").selectOption("custom");
  await expect(page.locator("#custom-url-group")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load source" })).toBeDisabled();

  await page.locator("#custom-url").fill("https://example.com/scene.copc.laz");
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
});

test("one-click Load source auto-probes and loads directly, and blocks HTTP 404", async ({
  page,
}) => {
  await page.route("https://example.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (request.url().includes("missing.copc.laz")) {
      await route.fulfill({ status: 404, headers: corsHeaders, body: "not found" });
      return;
    }
    await route.fulfill({
      status: 206,
      headers: {
        ...corsHeaders,
        "content-range": "bytes 0-1023/8192",
        "content-length": "1024",
      },
      body: makeCopcProbeBody(),
    });
  });

  await page.goto("./");
  await page.evaluate(() => {
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { useCameraResetLayerMock(): void };
      }
    ).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock();
  });

  await page.locator("#remote-source").selectOption("custom");
  await page.locator("#custom-url").fill("https://example.com/direct.copc.laz");
  await page.getByRole("button", { name: "Load source" }).click();

  await expect(page.locator("#source-status")).toHaveText("Loaded Custom URL");
  await expect(page.locator("#source-inline-feedback")).toHaveText("Loaded Custom URL");

  await page.locator("#custom-url").fill("https://example.com/missing.copc.laz");
  await page.getByRole("button", { name: "Load source" }).click();
  await expect(page.locator("#source-inline-feedback")).toContainText("HTTP 404");
  await expect(page.getByRole("button", { name: "Load source" })).toBeDisabled();
});

test("follows OS color scheme by default and persists manual Light/Dark theme toggles", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("./");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const lightBg = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--ui-bg").trim(),
  );
  expect(lightBg.toLowerCase()).toBe("#ffffff");

  const toggle = page.locator("#theme-toggle");
  await expect(toggle).toHaveAccessibleName("Switch to dark mode");
  await toggle.click();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAccessibleName("Switch to light mode");
  const darkBg = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--ui-bg").trim(),
  );
  expect(darkBg.toLowerCase()).toBe("#171717");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), themeStorageKey),
  ).toBe("dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#171717",
  );

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), themeStorageKey),
  ).toBe("light");
});

test("keeps tablet layout balanced with full-height sidebar and visible statusbar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("./");

  const metrics = await page.evaluate(() => {
    const grid = document.querySelector(".workbench-three-column")!.getBoundingClientRect();
    const left = document.querySelector(".workbench-panel-shell--left")!.getBoundingClientRect();
    const viewport = document.querySelector(".workbench-viewport")!.getBoundingClientRect();
    const right = document.querySelector(".workbench-panel-shell--right")!.getBoundingClientRect();
    const status = document.querySelector(".workbench-statusbar")!.getBoundingClientRect();
    return {
      gridHeight: grid.height,
      leftHeight: left.height,
      viewportHeight: viewport.height,
      rightHeight: right.height,
      statusBottom: status.bottom,
      windowHeight: window.innerHeight,
    };
  });

  expect(Math.abs(metrics.leftHeight - metrics.gridHeight)).toBeLessThanOrEqual(2);
  expect(metrics.viewportHeight).toBeGreaterThan(metrics.rightHeight);
  expect(metrics.statusBottom).toBeLessThanOrEqual(metrics.windowHeight + 1);
});

test("keeps short landscape tablet viewports unclipped with scrollable details panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await page.goto("./");

  const metrics = await page.evaluate(() => {
    const grid = document.querySelector(".workbench-three-column")!.getBoundingClientRect();
    const viewport = document.querySelector(".workbench-viewport")!.getBoundingClientRect();
    const rightShell = document.querySelector(".workbench-panel-shell--right")!.getBoundingClientRect();
    const rightPanel = document.querySelector(".workbench-right-panel")! as HTMLElement;
    const status = document.querySelector(".workbench-statusbar")!.getBoundingClientRect();
    rightPanel.scrollTop = rightPanel.scrollHeight;
    const shareButton = document.querySelector("#workbench-panel-code .share-toolbar button")?.getBoundingClientRect();
    return {
      gridBottom: grid.bottom,
      viewportHeight: viewport.height,
      rightBottom: rightShell.bottom,
      rightHeight: rightShell.height,
      shareBottom: shareButton?.bottom ?? null,
      statusBottom: status.bottom,
      windowHeight: window.innerHeight,
    };
  });

  expect(metrics.viewportHeight).toBeGreaterThan(0);
  expect(metrics.rightHeight).toBeGreaterThan(0);
  expect(metrics.rightBottom).toBeLessThanOrEqual(metrics.gridBottom + 1);
  expect(metrics.shareBottom).not.toBeNull();
  expect(metrics.shareBottom!).toBeLessThanOrEqual(metrics.rightBottom + 1);
  expect(metrics.statusBottom).toBeLessThanOrEqual(metrics.windowHeight + 1);
});

test("keeps narrow mobile layout free of horizontal overflow with theme and source controls usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");

  const width = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);

  await expect(page.locator("#theme-toggle")).toBeVisible();
  await expect(page.locator("#locale-select")).toBeVisible();
  await page.getByRole("button", { name: "Load source" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
});

test("switches UI language live across English, Korean, and Japanese and persists choice", async ({
  page,
}) => {
  await page.goto("./");
  const select = page.locator("#locale-select");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(select).toHaveValue("en");

  await select.selectOption("ko");
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.locator("#load-remote")).toHaveText("소스 로드");
  await expect(page.locator("#probe-source")).toHaveText("사전 검사");
  await expect(page.getByRole("tab")).toHaveText(["코드", "소스", "상태", "데이터"]);
  await expect(
    page.locator('.schema-control-section[data-section="style"] > summary'),
  ).toHaveText("표현 스타일");
  await expect(page.locator("#apply-changes")).toHaveText("변경 적용");
  await expect(page.locator(".terrain-alignment-command__provider")).toContainText("WGS84 타원체 전용");
  await expect(page.getByRole("button", { name: "지형 추정" })).toBeVisible();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), localeStorageKey),
  ).toBe("ko");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.locator("#load-remote")).toHaveText("소스 로드");

  await select.selectOption("ja");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.locator("#load-remote")).toHaveText("ソースを読み込む");
  await expect(page.locator("#probe-source")).toHaveText("事前チェック");
  await expect(page.getByRole("tab")).toHaveText(["コード", "ソース", "状態", "データ"]);
  await expect(
    page.locator('.schema-control-section[data-section="style"] > summary'),
  ).toHaveText("表示スタイル");
  await expect(page.locator("#apply-changes")).toHaveText("変更を適用");
  await expect(page.locator(".terrain-alignment-command__provider")).toContainText("WGS84 楕円体のみ");
  await expect(page.getByRole("button", { name: "地形を推定" })).toBeVisible();
});

test("supports initial Korean and Japanese locales via ?lang= query parameter", async ({
  page,
}) => {
  await page.goto("./?lang=ko");
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.locator("#load-remote")).toHaveText("소스 로드");

  await page.goto("./?lang=ja");
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.locator("#load-remote")).toHaveText("ソースを読み込む");
});
