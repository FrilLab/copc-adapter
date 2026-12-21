import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const sourceUrl =
  "https://data.pointcloud.org/autzen/autzen-classified.copc.laz";

test("uses released Rust/WASM to load a local COPC file in both renderers", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 800, height: 600 });
  const file = fileURLToPath(new URL(
    "../../../crates/core/tests/fixtures/rust-only-golden-pf8.copc.laz",
    import.meta.url,
  ));
  await page.goto("./");
  await expect(page.getByRole("radio", { name: "Rust / WASM" })).toBeChecked();
  await page.locator("#copc-file").setInputFiles(file);
  const status = page.locator("#source-status");
  await expect(status).toHaveText("Loaded rust-only-golden-pf8.copc.laz", { timeout: 45_000 });
  await expect(page.locator("#metadata-backend")).toHaveText("rust");
  await expect(page.locator("#integration-example")).toContainText("backend: 'rust'");

  const renderer = page.getByRole("radiogroup", { name: "Renderer" });
  await renderer.getByRole("radio", { name: "Three.js" }).click();
  await expect(renderer.getByRole("radio", { name: "Three.js" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(status).toHaveText("Loading rust-only-golden-pf8.copc.laz…", { timeout: 5_000 });
  await expect(status).toHaveText("Loaded rust-only-golden-pf8.copc.laz", { timeout: 45_000 });
  await expect(page.locator("#metadata-renderer")).toHaveText("Three.js");
  await expect(page.locator("#viewer-heading")).toHaveText("Three.js", { timeout: 45_000 });
  await expect(page.locator("#metadata-backend")).toHaveText("rust");
  await expect(page.locator("#integration-example")).toContainText("CopcThreeLayer");
  await expect(page.locator("#integration-example")).toContainText("backend: 'rust'");
});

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

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Range",
  "access-control-expose-headers": "Content-Range, Content-Length",
};

type PlaygroundTestHooks = {
  useCameraResetLayerMock(): void;
  delayNextZoom(): void;
  releaseDelayedZoom(): void;
  failNextLoad(): void;
  failNextStyle(): void;
  failNextMissingAttributeStyle(): void;
  getMockZoomCount(): number;
  getMockLoadCount(): number;
  getMockDestroyCount(): number;
  getMockLayerCreateCount(): number;
  getMockStyleUpdateCount(): number;
  getMockStyleUpdate(): Readonly<Record<string, unknown>> | undefined;
  getMockOpacity(): number | undefined;
  getMockClippingVolume(): {
    readonly type: "box" | "planes";
    readonly coordinateSystem: "wgs84-ecef-meters";
    readonly minimum?: readonly [number, number, number];
    readonly maximum?: readonly [number, number, number];
  } | undefined;
  getAppliedConfig(): { pointSize: number; colorMode: string; maxNodes?: number } | undefined;
  getMockLayerSettings(): {
    rangeValidation?: string;
    attributeLoading?: string;
    pointFields?: readonly string[];
    coordinateCacheLayout?: string;
    retainSourceCoordinatesForQueries?: boolean;
    streaming?: { motionLookahead?: boolean; predictivePrefetch?: boolean };
  } | undefined;
  getMockBackendExtraDimensions(): unknown;
  getPendingConfig(): {
    colorMode: string;
    maxNodes?: number;
    classificationFilter?: { include?: readonly number[]; exclude?: readonly number[] };
    schemaOptionValues?: Readonly<Record<string, unknown>>;
  };
};

test("a local source selected during a remote probe supersedes the pending probe", async ({
  page,
}) => {
  let releaseProbe!: () => void;
  let probeStarted!: () => void;
  const probeGate = new Promise<void>((resolve) => {
    releaseProbe = resolve;
  });
  const probeStartedPromise = new Promise<void>((resolve) => {
    probeStarted = resolve;
  });
  let remoteLayerRequests = 0;
  let probeRequestSeen = false;

  await page.route("https://data.pointcloud.org/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (request.headers().range === "bytes=0-1023" && !probeRequestSeen) {
      probeRequestSeen = true;
      probeStarted();
      await probeGate;
      try {
        await route.fulfill({
          status: 206,
          headers: {
            ...corsHeaders,
            "content-range": "bytes 0-1023/8192",
            "content-length": "1024",
          },
          body: makeCopcProbeBody(),
        });
      } catch {
        // The source edit aborts this probe through its public AbortSignal.
      }
      return;
    }
    remoteLayerRequests += 1;
    await route.fulfill({
      status: 500,
      headers: corsHeaders,
      body: "stale source request",
    });
  });

  try {
    await page.goto("./");
    await page.getByRole("button", { name: "Probe source" }).click();
    await probeStartedPromise;
    await page.evaluate(() => {
      const status = document.querySelector("#source-status");
      if (!status) throw new Error("Source status element is missing");
      (window as Window & { __localLoadCount?: number }).__localLoadCount = 0;
      new MutationObserver(() => {
        if (status.textContent?.includes("Loading local.copc.laz")) {
          (
            window as Window & { __localLoadCount?: number }
          ).__localLoadCount! += 1;
        }
      }).observe(status, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await page.locator("#copc-file").setInputFiles({
      name: "local.copc.laz",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("invalid local COPC"),
    });
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as Window & { __localLoadCount?: number })
              .__localLoadCount ?? 0,
        ),
      )
      .toBeGreaterThan(0);
    await expect(page.locator("#source-status")).not.toHaveText(
      "Loading local.copc.laz…",
    );
    releaseProbe();
    await page.waitForTimeout(150);
    expect(remoteLayerRequests).toBe(0);
  } finally {
    releaseProbe();
  }
});

test("forwards schema-only settings to the created Playground runtime", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });

  await page.getByRole("radiogroup", { name: "HTTP Range Validation" })
    .getByRole("radio", { name: "Strict" }).click();
  await page.locator('details[data-section="streaming"] > summary').click();
  await page.getByRole("radiogroup", { name: "Motion Lookahead" })
    .getByRole("radio", { name: "Off" }).click();
  await page.getByRole("checkbox", { name: "Predictive Prefetch" }).check();

  await page.locator('details[data-section="attributes"] > summary').click();
  await expect(page.locator("#schema-point-field-intensity")).toBeHidden();
  await page.locator("#schema-attribute-loading").selectOption("required");
  await expect(page.locator("#schema-point-field-intensity")).toBeVisible();
  await page.locator("#schema-point-field-intensity").check();
  await expect(page.locator(".schema-special-attribute-loading .schema-option__hint"))
    .toContainText("Pick metadata can include: Position, Intensity");
  await page.locator('details[data-section="cache"] > summary').click();
  await page.locator('[data-option-id="cache.coordinateCacheLayout"] select').selectOption("E");
  await page.locator('[data-option-id="cache.retainSourceCoordinatesForQueries"] input[type="checkbox"]').check();

  await page.locator("#copc-file").setInputFiles({
    name: "schema-options.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded schema-options.copc.laz");

  const settings = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLayerSettings(),
  );
  expect(settings).toMatchObject({
    rangeValidation: "strict",
    attributeLoading: "required",
    pointFields: ["intensity"],
    coordinateCacheLayout: "E",
    retainSourceCoordinatesForQueries: true,
    streaming: { motionLookahead: false, predictivePrefetch: true },
  });
});

test("applies opacity and Cesium clipping to the active layer without reloading the source", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "runtime-settings.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded runtime-settings.copc.laz");

  const initialCounts = await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    return {
      layers: hooks?.getMockLayerCreateCount(),
      loads: hooks?.getMockLoadCount(),
    };
  });
  await page.locator("#schema-opacity-use-default").uncheck();
  await page.locator("#schema-opacity-value").fill("0.4");
  await page.locator("#schema-opacity-value").dispatchEvent("change");
  await page.locator("#apply-changes").evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockOpacity(),
  )).toBe(0.4);
  expect(await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    return { layers: hooks?.getMockLayerCreateCount(), loads: hooks?.getMockLoadCount() };
  })).toEqual(initialCounts);

  await page.locator("#schema-opacity-use-default").check();
  await page.locator("#apply-changes").evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockOpacity(),
  )).toBe(1);

  const filteringSection = page.locator('details[data-section="filtering"]');
  if (!(await filteringSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await filteringSection.locator(":scope > summary").evaluate((summary: HTMLElement) => summary.click());
  }
  await page.locator("#schema-clipping-enabled").check();
  await filteringSection.evaluate((element: HTMLDetailsElement) => { element.open = true; });
  const clippingAdvanced = page.locator(".schema-special-clipping__advanced");
  if (!(await clippingAdvanced.evaluate((element: HTMLDetailsElement) => element.open))) {
    await clippingAdvanced.locator(":scope > summary").click();
  }
  for (const [id, value] of [
    ["schema-clipping-min-x", "-1"],
    ["schema-clipping-min-y", "-1"],
    ["schema-clipping-min-z", "-1"],
    ["schema-clipping-max-x", "1"],
    ["schema-clipping-max-y", "1"],
    ["schema-clipping-max-z", "1"],
  ]) {
    const input = page.locator(`#${id}`);
    await input.fill(value);
    await input.dispatchEvent("change");
  }
  await page.locator("#apply-changes").evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockClippingVolume(),
  )).toEqual({
    type: "box",
    coordinateSystem: "wgs84-ecef-meters",
    minimum: [-1, -1, -1],
    maximum: [1, 1, 1],
  });
  expect(await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    return { layers: hooks?.getMockLayerCreateCount(), loads: hooks?.getMockLoadCount() };
  })).toEqual(initialCounts);
});

test("required attribute style errors explain that no field was fetched", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });

  await page.locator('details[data-section="attributes"] > summary').click();
  await page.locator("#schema-attribute-loading").selectOption("required");
  await page.locator("#copc-file").setInputFiles({
    name: "required-fields.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded required-fields.copc.laz");
  const loadCount = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  );

  await page.evaluate(() => {
    const target = window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks };
    const hooks = target.__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.failNextMissingAttributeStyle();
  });
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();

  await expect(page.locator("#style-error")).toContainText("No field was fetched");
  await expect(page.locator("#style-error")).toContainText("All or add the field under Additional standard fields");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  )).toBe(loadCount);
  await expect(page.locator("#integration-example")).not.toContainText('colorMode: \'intensity\'');
});

test("the same local file can be selected again after loading another source", async ({
  page,
}) => {
  let remoteLayerRequests = 0;
  let probeRequestSeen = false;
  await page.route("https://data.pointcloud.org/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (request.headers().range === "bytes=0-1023" && !probeRequestSeen) {
      probeRequestSeen = true;
      await route.fulfill({
        status: 206,
        headers: {
          ...corsHeaders,
          "content-range": "bytes 0-1023/8192",
          "content-length": "1024",
        },
        body: makeCopcProbeBody(),
      });
      return;
    }
    remoteLayerRequests += 1;
    await route.fulfill({
      status: 500,
      headers: corsHeaders,
      body: "fixture ends after its header",
    });
  });

  await page.goto("./");
  await page.evaluate(() => {
    const status = document.querySelector("#source-status");
    if (!status) throw new Error("Source status element is missing");
    (window as Window & { __localLoadCount?: number }).__localLoadCount = 0;
    new MutationObserver(() => {
      if (status.textContent?.includes("Loading repeat.copc.laz")) {
        (window as Window & { __localLoadCount?: number }).__localLoadCount! +=
          1;
      }
    }).observe(status, { childList: true, characterData: true, subtree: true });
  });
  const file = {
    name: "repeat.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("invalid local COPC"),
  };
  await page.locator("#copc-file").setInputFiles(file);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { __localLoadCount?: number }).__localLoadCount ??
          0,
      ),
    )
    .toBeGreaterThan(0);
  await expect(page.locator("#source-status")).not.toContainText(
    "Loading repeat.copc.laz",
  );

  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
  await page.getByRole("button", { name: "Load source" }).click();
  await expect.poll(() => remoteLayerRequests).toBeGreaterThan(0);

  await page.evaluate(() => {
    const status = document.querySelector("#source-status");
    if (!status) throw new Error("Source status element is missing");
    (window as Window & { __localLoadCount?: number }).__localLoadCount = 0;
    new MutationObserver(() => {
      if (status.textContent?.includes("Loading repeat.copc.laz")) {
        (window as Window & { __localLoadCount?: number }).__localLoadCount! +=
          1;
      }
    }).observe(status, { childList: true, characterData: true, subtree: true });
  });
  await page.locator("#copc-file").setInputFiles(file);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as Window & { __localLoadCount?: number }).__localLoadCount ??
          0,
      ),
    )
    .toBeGreaterThan(0);
});

test("uses a newly active public URL in generated code after a local file", async ({
  page,
}) => {
  let probeRequestSeen = false;
  await page.route("https://data.pointcloud.org/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (request.headers().range === "bytes=0-1023" && !probeRequestSeen) {
      probeRequestSeen = true;
      await route.fulfill({
        status: 206,
        headers: {
          ...corsHeaders,
          "content-range": "bytes 0-1023/8192",
          "content-length": "1024",
        },
        body: makeCopcProbeBody(),
      });
      return;
    }
    await route.fulfill({ status: 500, headers: corsHeaders, body: "unused" });
  });

  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  const fileBytes = Buffer.alloc(128);
  await page.locator("#copc-file").setInputFiles({
    name: "local-before-public.copc.laz",
    mimeType: "application/octet-stream",
    buffer: fileBytes,
  });
  await expect(page.locator("#source-status")).toHaveText(
    "Loaded local-before-public.copc.laz",
  );

  await page.locator("#remote-source").selectOption("custom");
  await page.locator("#custom-url").fill(sourceUrl);
  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
  await page.getByRole("button", { name: "Load source" }).click();

  await expect(page.locator("#source-status")).toHaveText("Loaded Custom URL");
  await expect(page.locator("#include-exact-source")).toBeChecked();
  await expect(page.locator("#integration-example")).toContainText(
    `const sourceUrl = '${sourceUrl}';`,
  );
});

test("explicit point-size apply restores the current camera pose after layer replacement", async ({
  page,
}) => {
  await page.goto("./");
  const testCamera = {
    longitude: -116.1234,
    latitude: 38.1234,
    height: 1234.5,
    heading: 123,
    pitch: -48,
    roll: 3,
  };
  await page.evaluate(() => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: {
          useCameraResetLayerMock(): void;
          setCameraView(view: PlaygroundCameraView): void;
        };
      }
    ).__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "camera-test.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("test source"),
  });
  await expect(page.locator("#source-status")).toHaveText(
    "Loaded camera-test.copc.laz",
  );
  await page.evaluate((camera) => {
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: {
          setCameraView(view: PlaygroundCameraView): void;
        };
      }
    ).__COPC_PLAYGROUND_TEST__?.setCameraView(camera);
  }, testCamera);

  const initialLoads = await page.evaluate(() =>
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { getMockLoadCount(): number };
      }
    ).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  );
  await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>("#point-size");
    if (!slider) throw new Error("Point-size slider is missing");
    slider.value = "7";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: { getMockLoadCount(): number };
          }
        ).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
      ),
    )
    .toBe(initialLoads);
  await page.locator("#point-size").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: { getMockLoadCount(): number };
          }
        ).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
      ),
    )
    .toBe((initialLoads ?? 0) + 1);

  const restored = await page.evaluate(() =>
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { getCameraView(): PlaygroundCameraView };
      }
    ).__COPC_PLAYGROUND_TEST__?.getCameraView(),
  );
  expect(restored?.longitude).toBeCloseTo(testCamera.longitude, 5);
  expect(restored?.latitude).toBeCloseTo(testCamera.latitude, 5);
  expect(restored?.height).toBeCloseTo(testCamera.height, 2);
  expect(restored?.heading).toBeCloseTo(testCamera.heading, 5);
  expect(restored?.pitch).toBeCloseTo(testCamera.pitch, 5);
  expect(restored?.roll).toBeCloseTo(testCamera.roll, 5);
});

test("a source selection change disposes an in-flight layer load", async ({
  page,
}) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: {
          useCameraResetLayerMock(): void;
          delayNextLoad(): void;
          getMockDestroyCount(): number;
        };
      }
    ).__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
    hooks.delayNextLoad();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "pending.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("test source"),
  });
  await expect(page.locator("#source-status")).toHaveText(
    "Loading pending.copc.laz…",
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: { getMockLoadCount(): number };
          }
        ).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
      ),
    )
    .toBe(1);
  await page.locator("#remote-source").selectOption("chicago");
  await expect(page.locator("#source-status")).toHaveText("Waiting for a source");
  const destroyCount = await page.evaluate(() =>
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { getMockDestroyCount(): number };
      }
    ).__COPC_PLAYGROUND_TEST__?.getMockDestroyCount(),
  );
  expect(destroyCount).toBe(1);
});

test("editing a URL while its probe is pending invalidates the exact probe identity", async ({ page }) => {
  let releaseProbe!: () => void;
  let probeStarted!: () => void;
  const probeGate = new Promise<void>((resolve) => { releaseProbe = resolve; });
  const started = new Promise<void>((resolve) => { probeStarted = resolve; });
  await page.route("https://example.com/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    probeStarted();
    await probeGate;
    try {
      await route.fulfill({
        status: 206,
        headers: { ...corsHeaders, "content-range": "bytes 0-1023/8192", "content-length": "1024" },
        body: makeCopcProbeBody(),
      });
    } catch {
      // The edited URL aborts this probe through its public AbortSignal.
    }
  });
  try {
    await page.goto("./");
    await page.locator("#remote-source").selectOption("custom");
    await page.locator("#custom-url").fill("https://example.com/first.copc.laz");
    await page.getByRole("button", { name: "Probe source" }).click();
    await started;
    await page.locator("#custom-url").fill("https://example.com/second.copc.laz");
    releaseProbe();
    await expect(page.getByRole("button", { name: "Probe source" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Load source" })).toBeDisabled();
    await expect(page.locator("#source-probe")).toHaveText("Source changed. Probe it before loading.");
    await expect(page.locator("#source-probe-details")).toBeHidden();
  } finally {
    releaseProbe();
  }
});

test("a known HTTP incompatibility explains the failure and blocks loading", async ({ page }) => {
  await page.route("https://example.com/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await route.fulfill({ status: 404, headers: corsHeaders, body: "not found" });
  });
  await page.goto("./");
  await page.locator("#remote-source").selectOption("custom");
  await page.locator("#custom-url").fill("https://example.com/missing.copc.laz");
  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.locator("#probe-http-status")).toHaveText("404");
  await expect(page.locator("#source-probe")).toContainText("returned HTTP 404");
  await expect(page.getByRole("button", { name: "Load source" })).toBeDisabled();
});

test("a browser-hidden probe failure stays unknown and supports an explicit load attempt", async ({ page }) => {
  await page.route("https://example.com/**", async (route) => {
    await route.abort("failed");
  });
  await page.goto("./");
  await page.locator("#remote-source").selectOption("custom");
  await page.locator("#custom-url").fill("https://example.com/unknown.copc.laz");
  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.locator("#probe-reachable")).toHaveText("No");
  await expect(page.locator("#probe-cors")).toHaveText("Unknown");
  await expect(page.locator("#source-probe")).toContainText("compatibility is unknown");
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled();
  await page.getByRole("button", { name: "Load source" }).click();
  await expect(page.locator("#source-status")).toHaveAttribute("data-status", "error");
  await expect(page.locator("#source-status")).toContainText("Check host CORS and Range support");
  await expect(page.locator("#source-status")).not.toContainText("token");
});

test("failed Apply keeps the previous runtime and active generated configuration", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "still-active.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded still-active.copc.laz");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.failNextLoad());
  await page.locator("#point-size-value").fill("4");
  await page.locator("#point-size-value").dispatchEvent("change");
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toContainText("The previous layer is still active.");
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.pointSize)).toBe(3);
  await expect(page.locator("#integration-example")).not.toContainText("pointSize: 4");
  await expect(page.locator(".runtime-host")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockDestroyCount())).toBe(1);
});

test("applies custom elevation range and ramp through Cesium and copies only applied values", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "elevation-ramp.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded elevation-ramp.copc.laz");
  const before = await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__;
    return { loads: hooks?.getMockLoadCount(), styles: hooks?.getMockStyleUpdateCount() };
  });

  const range = page.locator('[data-option-id="style.elevationRange"]');
  const ramp = page.locator('[data-option-id="style.elevationStyle"]');
  await expect(range).toBeVisible();
  await expect(ramp).toBeVisible();
  await expect(ramp.locator(".elevation-ramp-legend-label")).toContainText("dataset bounds (m)");
  await expect(ramp.locator(".elevation-ramp-legend-label")).toContainText("WGS 84 ellipsoidal height");

  await range.getByLabel("Elevation range minimum metres").fill("10");
  await range.getByLabel("Elevation range minimum metres").dispatchEvent("change");
  await range.getByLabel("Elevation range maximum metres").fill("100");
  await range.getByLabel("Elevation range maximum metres").dispatchEvent("change");
  await ramp.getByLabel("Elevation color preset").selectOption("thermal");
  const legend = ramp.locator(".dimension-ramp-legend");
  const linearGradient = await legend.evaluate((element) => (element as HTMLElement).style.background);
  expect(linearGradient).toContain("rgba(48, 18, 59, 0.9) 0%");
  expect(linearGradient).toContain("rgba(69, 107, 227, 0.9) 25%");
  await ramp.getByLabel("Elevation ramp interpolation").selectOption("step");
  const stepGradient = await legend.evaluate((element) => (element as HTMLElement).style.background);
  expect(stepGradient).toContain("rgba(48, 18, 59, 0.9) 25%, rgba(69, 107, 227, 0.9) 25%");
  await ramp.locator(".dimension-palette-details > summary").click();
  await ramp.getByLabel("Stop 1 alpha from 0 to 1").fill("0.45");
  await ramp.getByLabel("Stop 1 alpha from 0 to 1").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
  await expect(page.locator("#integration-example")).not.toContainText("elevationRange");

  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  const code = page.locator("#integration-example");
  await expect(code).toContainText("layer.setStyle({");
  await expect(code).toContainText("elevationRange");
  await expect(code).toContainText("interpolation: 'step'");
  await expect(code).toContainText("alpha: 0.45");
  const applied = await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__;
    return {
      loads: hooks?.getMockLoadCount(),
      styles: hooks?.getMockStyleUpdateCount(),
      update: hooks?.getMockStyleUpdate(),
    };
  });
  expect(applied.loads).toBe(before.loads);
  expect(applied.styles).toBeGreaterThan(before.styles ?? 0);
  expect(applied.update?.elevationRange).toEqual({ min: 10, max: 100 });
  expect((applied.update?.elevationStyle as { interpolation?: string } | undefined)?.interpolation).toBe("step");

  await range.getByLabel("Elevation range minimum metres").fill("150");
  await range.getByLabel("Elevation range minimum metres").dispatchEvent("change");
  await expect(range.locator(".schema-option__error")).toContainText("minimum less than maximum");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await expect(code).toContainText("max: 100");

  await range.getByLabel("Elevation range minimum metres").fill("20");
  await range.getByLabel("Elevation range minimum metres").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
  await range.getByRole("button", { name: "Use dataset range" }).click();
  await ramp.getByRole("button", { name: "Reset ramp" }).click();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await expect(code).not.toContainText("elevationRange");
  await expect(code).not.toContainText("elevationStyle");
  const reset = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockStyleUpdate(),
  );
  expect(reset?.elevationRange).toBeNull();
  expect(reset?.elevationStyle).toBeNull();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  )).toBe(before.loads);
});

test("a newer source selection supersedes a pending Apply without destroying the active layer", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "active-before-stale-apply.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded active-before-stale-apply.copc.laz");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks & { delayNextLoad(): void } }).__COPC_PLAYGROUND_TEST__;
    hooks?.delayNextLoad();
  });
  await page.locator("#point-size-value").fill("5");
  await page.locator("#point-size-value").dispatchEvent("change");
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toHaveText("Loading active-before-stale-apply.copc.laz…");
  await page.locator("#remote-source").selectOption("chicago");
  await expect(page.locator("#source-status")).toHaveText("Loaded active-before-stale-apply.copc.laz");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks & { releaseDelayedLoad(): void } }).__COPC_PLAYGROUND_TEST__;
    hooks?.releaseDelayedLoad();
  });
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockDestroyCount())).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.pointSize)).toBe(3);
  await expect(page.locator(".runtime-host")).toHaveCount(1);
});

test("Cesium color and classification styles use setStyle without replacing the layer", async ({ page }) => {
  test.setTimeout(process.env.CI ? 120_000 : 60_000);
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "style-test.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded style-test.copc.laz");
  const before = await page.evaluate(() => ({
    loads: (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
    styles: (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockStyleUpdateCount(),
  }));
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();
  await expect(page.locator("#integration-example")).toContainText("layer.setStyle({ colorMode: 'intensity' });");
  await page.locator("#classification-include-enabled").check();
  await expect(page.locator('#classification-catalog option[value="2"]')).toHaveText("2 · Ground");
  await page.locator("#classification-catalog").selectOption("2");
  await page.locator("#classification-add-include").click();
  await expect(page.locator("#classification-include")).toHaveValue("2");
  await page.locator("#classification-include").fill("6, 2, 6");
  await page.locator("#classification-include").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply filter" })).toBeEnabled();
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator("#classification-active")).toHaveText("Include [2, 6]");
  await expect(page.locator("#integration-example")).toContainText("classificationFilter");
  await page.locator("#classification-include-enabled").uncheck();
  await page.locator("#classification-exclude-enabled").check();
  await page.locator("#classification-exclude").fill("7, 18");
  await page.locator("#classification-exclude").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply filter" })).toBeEnabled();
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator("#classification-active")).toHaveText("Exclude [7, 18]");
  await page.locator("#classification-include-enabled").check();
  await page.locator("#classification-include").fill("");
  await page.locator("#classification-include").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply filter" })).toBeEnabled();
  const applyFilter = page.locator("#apply-classification");
  await applyFilter.scrollIntoViewIfNeeded();
  await applyFilter.focus();
  await applyFilter.press("Enter");
  await expect(page.locator("#classification-active")).toHaveText("Include [] · Exclude [7, 18]");
  await expect(page.locator("#integration-example")).toContainText(
    "classificationFilter: { exclude: [7, 18], include: [] }",
  );
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.locator("#classification-active")).toHaveText("No filter");
  await page.locator("#classification-include-enabled").check();
  await page.locator("#classification-include").fill("256");
  await page.locator("#classification-include").dispatchEvent("change");
  await expect(page.locator("#classification-error")).toContainText("integers from 0 to 255");
  const after = await page.evaluate(() => ({
    loads: (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
    styles: (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockStyleUpdateCount(),
  }));
  expect(after.loads).toBe(before.loads);
  expect(after.styles).toBeGreaterThan((before.styles ?? 0) + 3);
  await expect(page.locator("#integration-example")).not.toContainText("classificationFilter");
});

test("applying Cesium color preserves an unapplied classification filter draft", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "pending-classification.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded pending-classification.copc.laz");
  const loads = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  );

  await page.locator("#classification-include-enabled").check();
  await page.locator("#classification-include").fill("6, 2, 6");
  await page.locator("#classification-include").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply filter" })).toBeEnabled();
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();

  await expect(page.locator("#classification-include")).toHaveValue("2, 6");
  await expect(page.getByRole("button", { name: "Apply filter" })).toBeEnabled();
  await expect(page.locator("#classification-active")).toHaveText("No filter");
  await expect(page.locator("#integration-example")).toContainText("layer.setStyle({ colorMode: 'intensity' });");
  await expect(page.locator("#integration-example")).not.toContainText("classificationFilter");

  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator("#classification-active")).toHaveText("Include [2, 6]");
  await expect(page.locator("#integration-example")).toContainText(
    "classificationFilter: { include: [2, 6] }",
  );
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  )).toBe(loads);
});

test("returning to active Cesium reconciles pending color through setStyle", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "renderer-color-reconcile.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded renderer-color-reconcile.copc.laz");
  const before = await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__;
    return {
      loads: hooks?.getMockLoadCount(),
      styles: hooks?.getMockStyleUpdateCount(),
    };
  });
  await page.getByRole("radiogroup", { name: "Renderer" }).getByRole("radio", { name: "Three.js" }).click();
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().colorMode,
  )).toBe("intensity");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.colorMode,
  )).toBe("elevation");

  await page.getByRole("radiogroup", { name: "Renderer" }).getByRole("radio", { name: "Cesium" }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.colorMode,
  )).toBe("intensity");
  await expect(page.locator("#integration-example")).toContainText("layer.setStyle({ colorMode: 'intensity' });");
  const after = await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__;
    return {
      loads: hooks?.getMockLoadCount(),
      styles: hooks?.getMockStyleUpdateCount(),
    };
  });
  expect(after.loads).toBe(before.loads);
  expect(after.styles).toBe((before.styles ?? 0) + 1);
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
});

test("failed color reconciliation keeps the previous Cesium style and active state", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "renderer-color-failure.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded renderer-color-failure.copc.laz");
  const loads = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  );
  await page.getByRole("radiogroup", { name: "Renderer" }).getByRole("radio", { name: "Three.js" }).click();
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();
  await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.failNextStyle(),
  );
  await page.getByRole("radiogroup", { name: "Renderer" }).getByRole("radio", { name: "Cesium" }).click();
  await expect(page.locator("#style-error")).toContainText("Style was not applied");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.colorMode,
  )).toBe("elevation");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().colorMode,
  )).toBe("elevation");
  await expect(page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Elevation" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLoadCount(),
  )).toBe(loads);
});

test("numeric entries retain valid values outside the quick-slider ranges", async ({ page }) => {
  await page.goto("./");
  await page.locator('details[data-section="streaming"] > summary').click();
  await page.locator('details[data-section="performance"] > summary').click();
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "wide-config.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded wide-config.copc.laz");
  await page.locator("#point-size-value").fill("12");
  await page.locator("#point-size-value").dispatchEvent("change");
  await page.locator("#max-nodes-value").fill("60");
  await page.locator("#max-nodes-value").dispatchEvent("change");
  await page.locator("#max-points-value").fill("2000000");
  await page.locator("#max-points-value").dispatchEvent("change");
  await expect(page.getByRole("slider", { name: "Point size" })).toBeDisabled();
  await expect(page.getByRole("slider", { name: "Max selected nodes" })).toBeEnabled();
  await expect(page.getByRole("slider", { name: "Max selected nodes" })).toHaveValue("60");
  await expect(page.getByRole("slider", { name: "Max rendered points" })).toBeDisabled();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toHaveText("Loaded wide-config.copc.laz");
  await expect.poll(() => page.evaluate(() => {
    const config = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getAppliedConfig();
    return [config?.pointSize, config?.maxNodes, config?.maxRenderedPoints];
  })).toEqual([12, 60, 2_000_000]);
});

test("failed Cesium setStyle preserves active state and does not reload the layer", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "style-failure.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded style-failure.copc.laz");
  const loads = await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockLoadCount());
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.failNextStyle());
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();
  await expect(page.locator("#style-error")).toContainText("Style was not applied");
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.colorMode)).toBe("elevation");
  await expect(page.locator("#integration-example")).not.toContainText('"intensity"');
  await expect.poll(() => page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.getMockLoadCount())).toBe(loads);
});

test("Reset to defaults keeps the loaded local source and restores active style", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "reset-source.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-source.copc.laz");
  await expect(page.locator("#metadata-crs")).toHaveText("Not available");
  await page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio", { name: "Intensity" }).click();
  await page.locator("#point-size-value").fill("4");
  await page.locator("#point-size-value").dispatchEvent("change");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-source.copc.laz");
  await expect(page.locator("#integration-example")).toContainText("pointSize: 4");
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-source.copc.laz");
  await expect(page.locator("#point-size-value")).toHaveValue("3");
  await expect(page.locator("#config-state")).toContainText("Pending settings differ");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
  await expect(page.locator("#integration-example")).toContainText("colorMode: 'elevation'");
  await expect(page.locator("#integration-example")).toContainText("pointSize: 4");
  await expect(page.locator("#include-share-source")).toBeDisabled();
  await expect(page).toHaveURL(/pointSize=3/);
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-source.copc.laz");
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeDisabled();
  await expect(page.locator("#integration-example")).not.toContainText("pointSize: 4");
});

test("Reset to defaults clears a restored classification filter before loading", async ({ page }) => {
  await page.goto("./?classificationInclude=");
  await page.evaluate(() => {
    const hooks = (window as Window & {
      __COPC_PLAYGROUND_TEST__?: { useCameraResetLayerMock(): void };
    }).__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  await expect(page.locator("#classification-active")).toHaveText("No filter");
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  const resetFilter = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().classificationFilter,
  );
  expect(resetFilter).toBeUndefined();
  await expect(page).not.toHaveURL(/classificationInclude=/);

  await page.locator("#copc-file").setInputFiles({
    name: "reset-unloaded-filter.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-unloaded-filter.copc.laz");
  await expect(page.locator("#classification-active")).toHaveText("No filter");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.colorMode,
  )).toBe("elevation");
});

test("Reset to defaults clears schema-only and inactive renderer settings before loading", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());

  const renderer = page.getByRole("radiogroup", { name: "Renderer" });
  const attributesSection = page.locator('details[data-section="attributes"]');
  if (!(await attributesSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await attributesSection.locator(":scope > summary").click();
  }
  await page.locator("#schema-attribute-loading").selectOption("required");
  await page.locator("#schema-point-field-intensity").check();
  await expect.poll(() => page.evaluate(() => {
    const values = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues ?? {};
    return [values["attributes.attributeLoading"], values["attributes.pointFields"]];
  })).toEqual(["required", ["intensity"]]);

  await renderer.getByRole("radio", { name: "Three.js" }).click();
  await expect.poll(() => page.evaluate(() => {
    const values = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues ?? {};
    return [values["attributes.attributeLoading"], values["attributes.pointFields"]];
  })).toEqual([undefined, undefined]);
  await renderer.getByRole("radio", { name: "Cesium" }).click();
  await expect.poll(() => page.evaluate(() => {
    const values = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues ?? {};
    return [values["attributes.attributeLoading"], values["attributes.pointFields"]];
  })).toEqual(["required", ["intensity"]]);

  await renderer.getByRole("radio", { name: "Three.js" }).click();
  const streamingSection = page.locator('details[data-section="streaming"]');
  if (!(await streamingSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await streamingSection.locator(":scope > summary").click();
  }
  const concurrentLoads = page.locator("#max-concurrent-node-loads");
  await concurrentLoads.fill("7");
  await concurrentLoads.dispatchEvent("change");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues?.[
        "streaming.maxConcurrentNodeLoads"
      ],
  )).toBe(7);

  await renderer.getByRole("radio", { name: "Cesium" }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues?.[
        "streaming.maxConcurrentNodeLoads"
      ],
  )).toBe(7);
  if (!(await attributesSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await attributesSection.locator(":scope > summary").click();
  }
  await page.locator("#schema-attribute-loading").selectOption("required");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues?.[
        "attributes.attributeLoading"
      ],
  )).toBe("required");

  await renderer.getByRole("radio", { name: "Three.js" }).click();
  await expect.poll(() => page.evaluate(() =>
    Object.hasOwn(
      (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
        .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues ?? {},
      "attributes.attributeLoading",
    ),
  )).toBe(false);

  if (!(await streamingSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await streamingSection.locator(":scope > summary").click();
  }
  await page.locator("#motion-lookahead-control").getByRole("radio", { name: "Off" }).click();
  const sourceSection = page.locator('details[data-section="source"]');
  if (!(await sourceSection.evaluate((element: HTMLDetailsElement) => element.open))) {
    await sourceSection.locator(":scope > summary").click();
  }
  await page.locator("#range-validation-control").getByRole("radio", { name: "Strict" }).click();
  await expect.poll(() => page.evaluate(() => {
    const values = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues ?? {};
    return [values["streaming.motionLookahead"], values["source.rangeValidation"]];
  })).toEqual([false, "strict"]);

  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().schemaOptionValues,
  )).toEqual({});
  await expect(page.locator("#motion-lookahead-control").getByRole("radio", { name: "On" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#range-validation-control").getByRole("radio", { name: "HEAD Fallback" })).toHaveAttribute("aria-checked", "true");

  await page.locator("#copc-file").setInputFiles({
    name: "reset-schema-values.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded reset-schema-values.copc.laz");
  const settings = await page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockLayerSettings(),
  );
  expect(settings?.rangeValidation).toBeUndefined();
  expect(settings?.attributeLoading).toBeUndefined();
  expect(settings?.streaming?.motionLookahead).toBeUndefined();
});

test("Extra Dimensions configures copc-js before the Playground layer is created", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator('details[data-section="attributes"] > summary').click();
  const extraDimensions = page.getByRole("textbox", { name: "Extra Dimensions" });
  await expect(extraDimensions).toHaveCount(0);
  await page.getByRole("radio", { name: "JavaScript" }).click();
  await extraDimensions.fill("gps-time, leg_id");
  await extraDimensions.dispatchEvent("change");
  await page.getByRole("radio", { name: "Rust / WASM" }).click();
  await expect(extraDimensions).toHaveCount(0);
  await page.getByRole("radio", { name: "JavaScript" }).click();
  await expect(extraDimensions).toHaveValue("gps-time, leg_id");

  await page.locator("#copc-file").setInputFiles({
    name: "extra-dimensions.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded extra-dimensions.copc.laz");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockBackendExtraDimensions(),
  )).toEqual(["gps-time", "leg_id"]);
});

test("synchronizing valid controls clears stale numeric validation", async ({ page }) => {
  await page.goto("./");
  await page.locator('details[data-section="streaming"] > summary').click();
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "numeric-validation.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded numeric-validation.copc.laz");
  const maxNodes = page.locator("#max-nodes-value");
  await maxNodes.fill("0");
  await maxNodes.dispatchEvent("change");
  await expect(maxNodes).toHaveAttribute("aria-invalid", "true");
  await page.locator("#point-size-value").fill("4");
  await page.locator("#point-size-value").dispatchEvent("change");
  await expect(maxNodes).toHaveValue("24");
  await expect(maxNodes).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#config-validation")).toBeHidden();
  await expect(page.getByRole("button", { name: "Apply changes" })).toBeEnabled();
});

test("a rejected schema edit blocks Apply until the value is corrected", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "invalid-schema-edit.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded invalid-schema-edit.copc.laz");
  await page.locator('details[data-section="streaming"] > summary').click();

  const pointSize = page.locator("#point-size-value");
  await pointSize.fill("4");
  await pointSize.dispatchEvent("change");
  const applyButton = page.getByRole("button", { name: "Apply changes" });
  await expect(applyButton).toBeEnabled();

  const maxNodes = page.locator("#max-nodes-value");
  await maxNodes.fill("0");
  await maxNodes.dispatchEvent("change");
  await expect(maxNodes).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#config-validation")).toContainText("Max selected nodes");
  await expect(applyButton).toBeDisabled();
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getPendingConfig().maxNodes,
  )).toBe(24);

  await maxNodes.fill("32");
  await maxNodes.dispatchEvent("change");
  await expect(maxNodes).not.toHaveAttribute("aria-invalid", "true");
  await expect(applyButton).toBeEnabled();
  await applyButton.click();
  await expect(page.locator("#source-status")).toHaveText("Loaded invalid-schema-edit.copc.laz");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getAppliedConfig()?.maxNodes,
  )).toBe(32);
});

test("Cesium load becomes active before its camera zoom finishes", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
    hooks.delayNextZoom();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "delayed-zoom.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded delayed-zoom.copc.laz");
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.getMockZoomCount(),
  )).toBe(1);
  await expect(page.locator(".runtime-host")).toHaveCount(1);
  await expect.poll(() => page.locator(".runtime-host").evaluate((host) => getComputedStyle(host).visibility)).toBe("visible");
  await page.evaluate(() => {
    (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks })
      .__COPC_PLAYGROUND_TEST__?.releaseDelayedZoom();
  });
});

test("camera movement during a layer reload is preserved", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: {
          useCameraResetLayerMock(): void;
          delayNextLoad(): void;
          releaseDelayedLoad(): void;
          setCameraView(view: PlaygroundCameraView): void;
          getCameraView(): PlaygroundCameraView;
        };
      }
    ).__COPC_PLAYGROUND_TEST__;
    if (!hooks) throw new Error("Playground test hooks are unavailable");
    hooks.useCameraResetLayerMock();
  });
  await page.locator("#copc-file").setInputFiles({
    name: "camera-during-load.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("test source"),
  });
  await expect(page.locator("#source-status")).toHaveText(
    "Loaded camera-during-load.copc.laz",
  );
  const userCamera = {
    longitude: -104.9876,
    latitude: 39.7654,
    height: 9876.5,
    heading: 91,
    pitch: -52,
    roll: 0,
  };
  await page.evaluate(() => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { delayNextLoad(): void };
      }
    ).__COPC_PLAYGROUND_TEST__;
    hooks?.delayNextLoad();
  });
  await page.locator("#point-size").evaluate((element: HTMLInputElement) => {
    element.value = "8";
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.getByRole("button", { name: "Apply changes" }).click();
  await expect(page.locator("#source-status")).toHaveText(
    "Loading camera-during-load.copc.laz…",
  );
  await page.locator("#cesium-container").dispatchEvent("pointerdown");
  await page.evaluate((camera) => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: {
          setCameraView(view: PlaygroundCameraView): void;
        };
      }
    ).__COPC_PLAYGROUND_TEST__;
    hooks?.setCameraView(camera);
  }, userCamera);
  await page.evaluate(() => {
    const hooks = (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { releaseDelayedLoad(): void };
      }
    ).__COPC_PLAYGROUND_TEST__;
    hooks?.releaseDelayedLoad();
  });
  await expect(page.locator("#source-status")).toHaveText(
    "Loaded camera-during-load.copc.laz",
  );
  const actual = await page.evaluate(() =>
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { getCameraView(): PlaygroundCameraView };
      }
    ).__COPC_PLAYGROUND_TEST__?.getCameraView(),
  );
  const zoomCount = await page.evaluate(() =>
    (
      window as Window & {
        __COPC_PLAYGROUND_TEST__?: { getMockZoomCount(): number };
      }
    ).__COPC_PLAYGROUND_TEST__?.getMockZoomCount(),
  );
  expect(zoomCount).toBe(1);
  expect(actual?.longitude).toBeCloseTo(userCamera.longitude, 5);
  expect(actual?.latitude).toBeCloseTo(userCamera.latitude, 5);
  expect(actual?.height).toBeCloseTo(userCamera.height, 2);
  expect(actual?.heading).toBeCloseTo(userCamera.heading, 5);
  expect(actual?.pitch).toBeCloseTo(userCamera.pitch, 5);
});

test("renderer, backend, and color controls stay keyboard-accessible without changing the applied example", async ({
  page,
}) => {
  await page.goto("./");
  await page.evaluate(() => (window as Window & { __COPC_PLAYGROUND_TEST__?: PlaygroundTestHooks }).__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock());
  await page.locator("#copc-file").setInputFiles({
    name: "keyboard-controls.copc.laz",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("local test source"),
  });
  await expect(page.locator("#source-status")).toHaveText("Loaded keyboard-controls.copc.laz");
  await page.getByRole("button", { name: "Explicit" }).click();
  await expect(page.locator("#integration-example")).toContainText("CopcCesiumLayer");
  const renderer = page.getByRole("radiogroup", { name: "Renderer" });
  const cesium = renderer.getByRole("radio", { name: "Cesium" });
  const three = renderer.getByRole("radio", { name: "Three.js" });
  await expect(cesium).toHaveAttribute("aria-checked", "true");
  await cesium.focus();
  await page.keyboard.press("ArrowRight");
  await expect(three).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#viewer-heading")).toHaveText("Cesium");
  await expect(page.locator("#integration-example")).toContainText(
    "CopcCesiumLayer",
  );

  const backend = page.getByRole("radiogroup", { name: "COPC backend" });
  await expect(
    backend.getByRole("radio", { name: "Rust / WASM" }),
  ).toHaveAttribute("aria-checked", "true");
  await backend.getByRole("radio", { name: "JavaScript" }).click();
  await expect(
    backend.getByRole("radio", { name: "JavaScript" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#integration-example")).toContainText(
    "backend: 'rust'",
  );

  const colors = page.getByRole("radiogroup", { name: "Color mode" });
  await expect(colors.getByRole("radio", { name: "RGB" })).toBeEnabled();
  await expect(page.getByRole("slider", { name: "Point size" })).toHaveValue(
    "3",
  );
});

test("responsive layout keeps the viewport visible and supports disclosures", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./");
  let layout = await page.evaluate(() => ({
    viewportWidth:
      document.querySelector("#cesium-container")?.getBoundingClientRect()
        .width ?? 0,
    viewportBottom:
      document.querySelector(".viewer-frame")?.getBoundingClientRect().bottom ??
      0,
    documentWidth: document.documentElement.scrollWidth,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
  }));
  expect(layout.viewportWidth).toBeGreaterThan(300);
  expect(layout.viewportBottom).toBeLessThanOrEqual(layout.windowHeight);
  expect(layout.documentWidth).toBeLessThanOrEqual(layout.windowWidth);

  await page.setViewportSize({ width: 390, height: 844 });
  layout = await page.evaluate(() => ({
    viewportWidth:
      document.querySelector("#cesium-container")?.getBoundingClientRect()
        .width ?? 0,
    viewportBottom:
      document.querySelector(".viewer-frame")?.getBoundingClientRect().bottom ??
      0,
    documentWidth: document.documentElement.scrollWidth,
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
  }));
  expect(layout.viewportWidth).toBeGreaterThan(300);
  expect(layout.documentWidth).toBeLessThanOrEqual(layout.windowWidth);
  await page.getByText("About supported sources").click();
  await expect(page.locator(".source-help")).toHaveAttribute("open", "");
});

test("custom URL input rejects malformed addresses before making a request", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("#remote-source").selectOption("custom");
  await page.locator("#custom-url").fill("not a url");
  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.getByRole("button", { name: "Load source" })).toBeDisabled();
  await expect(page.locator("#source-probe")).toHaveText(
    "Enter a valid absolute HTTP or HTTPS URL.",
  );
  await expect(page.locator("#source-status")).toHaveText(
    "Waiting for a source",
  );
});

for (const renderer of ["Cesium", "Three.js"] as const) {
  test(`${renderer} streams and inspects points from the public Autzen COPC`, async ({
    page,
  }) => {
    test.setTimeout(process.env.CI ? 300_000 : 150_000);
    await page.goto("./");
    if (renderer === "Three.js") {
      await page.getByRole("radio", { name: "Three.js" }).click();
    }
    await page.getByRole("button", { name: "Probe source" }).click();
    await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole("button", { name: "Load source" }).click();
    await expect(page.locator("#source-status")).toHaveText(
      "Loaded Autzen Stadium",
      { timeout: 120_000 },
    );
    await page.getByRole("tab", { name: "Source" }).click();
    await expect(page.locator("#probe-range")).toHaveText("Supported");
    await expect(page.locator("#probe-validation")).toHaveText(
      "Strict response validation",
    );
    await expect(page.locator("#metadata-summary")).toBeVisible();
    await expect(page.locator("#metadata-point-count")).not.toHaveText("Not available");
    await page.getByRole("tab", { name: "Health" }).click();
    if (renderer === "Three.js") {
      await expect(page.locator("#classification-include-enabled")).toBeDisabled();
      await expect(page.locator("#classification-help")).toContainText("active Cesium layer");
    }
    await expect
      .poll(
        async () =>
          Number(
            (
              await page.locator("#diagnostic-points").textContent()
            )?.replaceAll(",", ""),
          ),
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);

    const pickPosition = () =>
      page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: {
              getPickablePointScreenPosition():
                | { x: number; y: number }
                | undefined;
            };
          }
        ).__COPC_PLAYGROUND_TEST__?.getPickablePointScreenPosition(),
      );
    await expect.poll(pickPosition, { timeout: 30_000 }).toBeTruthy();
    const point = await pickPosition();
    if (!point)
      throw new Error("No pickable streamed point was found in the viewport.");
    const canvasBox = await page
      .locator("#cesium-container canvas")
      .boundingBox();
    if (!canvasBox)
      throw new Error("The renderer canvas has no visible bounds.");
    await page.mouse.click(canvasBox.x + point.x, canvasBox.y + point.y);
    const pointPopover = page.locator("[data-point-popover]");
    await expect(pointPopover).toBeVisible({
      timeout: 10_000,
    });
    await expect(pointPopover).toContainText("WGS84 ellipsoidal height (m)");
    await expect(page.locator("[data-point-highlight]")).toBeVisible();
    const popoverBounds = await pointPopover.boundingBox();
    const frameBounds = await page.locator("#viewer-frame").boundingBox();
    expect(popoverBounds).not.toBeNull();
    expect(frameBounds).not.toBeNull();
    expect(popoverBounds!.x).toBeGreaterThanOrEqual(frameBounds!.x);
    expect(popoverBounds!.y).toBeGreaterThanOrEqual(frameBounds!.y);
    expect(popoverBounds!.x + popoverBounds!.width).toBeLessThanOrEqual(
      frameBounds!.x + frameBounds!.width,
    );
    expect(popoverBounds!.y + popoverBounds!.height).toBeLessThanOrEqual(
      frameBounds!.y + frameBounds!.height,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(pointPopover).toBeVisible();
    const narrowPopoverBounds = await pointPopover.boundingBox();
    const narrowFrameBounds = await page.locator("#viewer-frame").boundingBox();
    expect(narrowPopoverBounds).not.toBeNull();
    expect(narrowFrameBounds).not.toBeNull();
    expect(narrowPopoverBounds!.x).toBeGreaterThanOrEqual(narrowFrameBounds!.x);
    expect(narrowPopoverBounds!.y).toBeGreaterThanOrEqual(narrowFrameBounds!.y);
    expect(narrowPopoverBounds!.x + narrowPopoverBounds!.width).toBeLessThanOrEqual(
      narrowFrameBounds!.x + narrowFrameBounds!.width,
    );
    expect(narrowPopoverBounds!.y + narrowPopoverBounds!.height).toBeLessThanOrEqual(
      narrowFrameBounds!.y + narrowFrameBounds!.height,
    );
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(pointPopover).toBeVisible();
    await pointPopover.getByText("More point data").click();
    await expect(pointPopover).toContainText("Point index");
    await page.getByRole("tab", { name: "Data" }).click();
    await expect(page.locator("#workbench-panel-data")).not.toContainText("Point index");
    await page.getByRole("tab", { name: "Health" }).click();

    if (renderer === "Cesium") {
      const highlight = page.locator("[data-point-highlight]");
      const markerPosition = async () => {
        const bounds = await highlight.boundingBox();
        return bounds ? [bounds.x, bounds.y] : null;
      };
      const markerBeforeCameraMove = await markerPosition();
      const obliqueCamera = await page.evaluate(() => {
        const hooks = (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
          }
        ).__COPC_PLAYGROUND_TEST__;
        if (!hooks) throw new Error("Playground test hooks are unavailable");
        const view = hooks.getCameraView();
        return { ...view, heading: view.heading + 15, pitch: -45 };
      });
      await page.evaluate((camera) => {
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
          }
        ).__COPC_PLAYGROUND_TEST__?.setCameraView(camera);
      }, obliqueCamera);
      await expect(pointPopover).toBeVisible();
      await expect
        .poll(markerPosition, { timeout: 15_000 })
        .not.toEqual(markerBeforeCameraMove);

      await page.locator("#focus-mode").selectOption("center-boost");
      await page
        .locator("#focus-radius")
        .evaluate((element: HTMLInputElement) => {
          element.value = "15";
          element.dispatchEvent(new Event("input", { bubbles: true }));
          element.dispatchEvent(new Event("change", { bubbles: true }));
        });
      await page
        .locator("#focus-bias")
        .evaluate((element: HTMLInputElement) => {
          element.value = "2";
          element.dispatchEvent(new Event("input", { bubbles: true }));
          element.dispatchEvent(new Event("change", { bubbles: true }));
        });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
                }
              ).__COPC_PLAYGROUND_TEST__?.getSnapshot()?.refinementFocusEnabled,
          ),
        )
        .toBe(true);
      await expect(page.locator("#diagnostic-algorithm")).toHaveText(
        "Foveated",
      );

      const checkGuideMapping = async (): Promise<void> => {
        await expect
          .poll(() =>
            page.evaluate(() => {
              const canvas = document.querySelector<HTMLCanvasElement>(
                "#cesium-container canvas",
              );
              const guide = document.querySelector<HTMLElement>("#focus-guide");
              if (!canvas || !guide)
                throw new Error("The Cesium canvas or focus guide is missing.");
              const canvasRect = canvas.getBoundingClientRect();
              const guideRect = guide.getBoundingClientRect();
              return (
                guideRect.width -
                0.3 * Math.min(canvasRect.width, canvasRect.height)
              );
            }),
          )
          .toBeCloseTo(0, 0);
        const centers = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>(
            "#cesium-container canvas",
          )!;
          const guide = document.querySelector<HTMLElement>("#focus-guide")!;
          const canvasRect = canvas.getBoundingClientRect();
          const guideRect = guide.getBoundingClientRect();
          return {
            x:
              guideRect.left +
              guideRect.width / 2 -
              (canvasRect.left + canvasRect.width / 2),
            y:
              guideRect.top +
              guideRect.height / 2 -
              (canvasRect.top + canvasRect.height / 2),
          };
        });
        expect(centers.x).toBeCloseTo(0, 0);
        expect(centers.y).toBeCloseTo(0, 0);
      };
      await checkGuideMapping();
      await page.setViewportSize({ width: 390, height: 844 });
      await checkGuideMapping();

      const centerSelection = await page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
          }
        ).__COPC_PLAYGROUND_TEST__?.getSnapshot(),
      );
      const cameraBeforeMovement = await page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
          }
        ).__COPC_PLAYGROUND_TEST__?.getCameraView(),
      );
      await page.locator("#focus-mode").selectOption("pinned");
      await page.locator("#focus-x").fill("0.76");
      await page.locator("#focus-x").dispatchEvent("change");
      await page.locator("#focus-y").fill("0.38");
      await page.locator("#focus-y").dispatchEvent("change");
      await expect
        .poll(() =>
          page.evaluate(() => {
            const snapshot = (
              window as Window & {
                __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
              }
            ).__COPC_PLAYGROUND_TEST__?.getSnapshot();
            return JSON.stringify({
              candidates: snapshot?.focusCandidateCount,
              weightMin: snapshot?.focusWeightMin,
              weightMax: snapshot?.focusWeightMax,
              influenced: snapshot?.focusInfluencedRefinementCount,
            });
          }),
        )
        .not.toBe(
          JSON.stringify({
            candidates: centerSelection?.focusCandidateCount,
            weightMin: centerSelection?.focusWeightMin,
            weightMax: centerSelection?.focusWeightMax,
            influenced: centerSelection?.focusInfluencedRefinementCount,
          }),
        );

      const cameraAfterMovement = await page.evaluate(() =>
        (
          window as Window & {
            __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
          }
        ).__COPC_PLAYGROUND_TEST__?.getCameraView(),
      );
      expect(cameraAfterMovement?.longitude).toBeCloseTo(
        cameraBeforeMovement?.longitude ?? 0,
        5,
      );
      expect(cameraAfterMovement?.latitude).toBeCloseTo(
        cameraBeforeMovement?.latitude ?? 0,
        5,
      );
      expect(cameraAfterMovement?.height).toBeCloseTo(
        cameraBeforeMovement?.height ?? 0,
        1,
      );
      expect(cameraAfterMovement?.pitch).toBeCloseTo(-45, 2);

      await page.locator("#focus-mode").selectOption("auto-center");
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  __COPC_PLAYGROUND_TEST__?: PlaygroundFocusTestHooks;
                }
              ).__COPC_PLAYGROUND_TEST__?.getSnapshot()?.refinementFocusEnabled,
          ),
        )
        .toBe(false);
    }
    await pointPopover.getByRole("button", { name: "Close point details" }).click();
    await expect(pointPopover).toBeHidden();
  });
}

test("the Rust/WASM backend streams the public Autzen COPC", async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto("./");
  let probeFixtureUsed = false;
  await page.route("https://data.pointcloud.org/**", async (route) => {
    if (
      !probeFixtureUsed &&
      route.request().headers().range === "bytes=0-1023"
    ) {
      probeFixtureUsed = true;
      await route.fulfill({
        status: 206,
        headers: {
          ...corsHeaders,
          "content-range": "bytes 0-1023/81123042",
          "content-length": "1024",
        },
        body: makeCopcProbeBody(),
      });
      return;
    }
    await route.continue();
  });
  await page.getByRole("radio", { name: "Rust / WASM" }).click();
  await page.getByRole("button", { name: "Probe source" }).click();
  await expect(page.getByRole("button", { name: "Load source" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Load source" }).click();
  await expect(page.locator("#source-status")).toHaveText(
    "Loaded Autzen Stadium",
    { timeout: 120_000 },
  );
  await expect
    .poll(
      async () =>
        Number(
          (await page.locator("#diagnostic-points").textContent())?.replaceAll(
            ",",
            "",
          ),
        ),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
});

type PlaygroundCameraView = {
  longitude: number;
  latitude: number;
  height: number;
  heading: number;
  pitch: number;
  roll: number;
};

type PlaygroundFocusTestHooks = {
  getCameraView(): PlaygroundCameraView;
  setCameraView(view: PlaygroundCameraView): void;
  getSnapshot():
    | {
        refinementAlgorithm?: string;
        refinementFocusEnabled?: boolean;
        focusCandidateCount?: number;
        focusWeightMin?: number;
        focusWeightMax?: number;
        focusInfluencedRefinementCount?: number;
        selectedNodeKeys?: readonly string[];
      }
    | undefined;
};
