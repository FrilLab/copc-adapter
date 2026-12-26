import assert from "node:assert/strict";
import test from "node:test";

import {
  applyWorkbenchConfiguration,
  buildSchemaApplicationPlan,
  configuredLayerLoadsIntensity,
  createWorkbenchConfigurationState,
  discardWorkbenchPending,
  getChangedWorkbenchOptionIds,
  isWorkbenchConfigurationDirty,
  materializeWorkbenchConstructorOptions,
  normalizeWorkbenchOptionValues,
  resolveSchemaBackendSelection,
  restoreWorkbenchConfiguration,
  serializeWorkbenchConfiguration,
  transitionRendererOptionValues,
  updateWorkbenchConfiguration,
  validateWorkbenchConfiguration,
} from "../index.ts";
import {
  NPM_0_6_CAPABILITIES,
  NPM_0_6_MANIFEST,
  NPM_0_7_1_CAPABILITIES,
  NPM_0_7_1_MANIFEST,
  WORKSPACE_CURRENT_CAPABILITIES,
  WORKSPACE_CURRENT_MANIFEST,
} from "../../schema/index.ts";

const cesiumContext = {
  manifest: NPM_0_6_MANIFEST,
  renderer: "cesium",
  runtimeCapabilities: NPM_0_6_CAPABILITIES,
};
const workspaceCesiumContext = {
  manifest: WORKSPACE_CURRENT_MANIFEST,
  renderer: "cesium",
  runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
};
const workspaceThreeContext = {
  manifest: WORKSPACE_CURRENT_MANIFEST,
  renderer: "three",
  runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
};

const focus = {
  type: "screen-circle",
  center: { x: 0.4, y: 0.6 },
  radius: 0.2,
  detailBias: 1.5,
};

function validValues(overrides = {}) {
  return {
    "renderer.engine": "cesium",
    "source.url": "https://example.test/data.copc.laz",
    "adapter.backend": "rust",
    "rendering.colorMode": "elevation",
    "streaming.maxNodes": 16,
    "streaming.maxScreenSpaceError": 8,
    ...overrides,
  };
}

test("configuration state keeps pending and applied snapshots detached", () => {
  const initial = validValues({
    "style.classificationFilter": { include: [2, 6] },
  });
  const state = createWorkbenchConfigurationState(initial, initial);
  initial["style.classificationFilter"].include.push(7);
  assert.deepEqual(state.pending["style.classificationFilter"], { include: [2, 6] });
  assert.equal(isWorkbenchConfigurationDirty(state), false);

  const update = updateWorkbenchConfiguration(
    state,
    { "rendering.colorMode": "intensity" },
    cesiumContext,
  );
  assert.equal(update.ok, true);
  assert.equal(update.state.pendingRevision, 1);
  assert.equal(update.state.applied["rendering.colorMode"], "elevation");
  assert.equal(isWorkbenchConfigurationDirty(update.state), true);
  assert.deepEqual(
    getChangedWorkbenchOptionIds(update.state.pending, update.state.applied),
    ["rendering.colorMode"],
  );
  assert.equal(isWorkbenchConfigurationDirty(discardWorkbenchPending(update.state)), false);
});

test("legacy nested and flat controls normalize into stable schema option IDs", () => {
  const values = normalizeWorkbenchOptionValues({
    renderer: "three",
    backend: "rust",
    maxNodes: 12,
    streaming: { maxDepth: 5 },
    maxRenderDistanceMeters: 42_000,
  });
  assert.deepEqual(values, {
    "renderer.engine": "three",
    "adapter.backend": "rust",
    "streaming.maxNodes": 12,
    "streaming.maxDepth": 5,
    "streaming.maxRenderDistanceMeters": 42_000,
  });
});

test("pending edits reject invalid and unsupported values without changing state", () => {
  const state = createWorkbenchConfigurationState(validValues());
  const invalid = updateWorkbenchConfiguration(
    state,
    { "streaming.maxNodes": Number.POSITIVE_INFINITY },
    cesiumContext,
  );
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.join(" "), /finite number/);
  assert.equal(invalid.state, state);

  const unsupported = updateWorkbenchConfiguration(
    state,
    { "streaming.maxConcurrentNodeLoads": 3 },
    cesiumContext,
  );
  assert.equal(unsupported.ok, false);
  assert.match(unsupported.errors.join(" "), /unsupported/);
  assert.equal(unsupported.state, state);
});

test("renderer and backend changes cannot make retained unsupported values valid", () => {
  const withFilter = createWorkbenchConfigurationState(
    validValues({ "style.classificationFilter": { include: [2] } }),
  );
  const rendererChange = updateWorkbenchConfiguration(
    withFilter,
    { "renderer.engine": "three" },
    cesiumContext,
  );
  assert.equal(rendererChange.ok, false);
  assert.match(rendererChange.errors.join(" "), /unsupported/);

  const extraDimensions = createWorkbenchConfigurationState(
    validValues({ "attributes.extraDimensions": ["gps-time"] }),
  );
  const backendChange = updateWorkbenchConfiguration(
    extraDimensions,
    { "adapter.backend": "rust" },
    cesiumContext,
  );
  assert.equal(backendChange.ok, false);
  assert.match(backendChange.errors.join(" "), /unavailable/);
});

test("renderer choices require the host runtime to advertise the renderer", () => {
  const unavailable = {
    ...cesiumContext,
    runtimeCapabilities: ["renderer.cesium", "cesium.runtime-style"],
  };
  const validation = validateWorkbenchConfiguration(
    validValues({ "renderer.engine": "three" }),
    unavailable,
  );
  assert.match(validation.errors.join(" "), /unavailable in the active host/);
});

test("plan maps nested constructor paths and keeps library-derived defaults omitted", () => {
  const plan = buildSchemaApplicationPlan(
    validValues({
      "streaming.maxScreenSpaceError": 5,
      "style.classificationFilter": { include: [2, 6] },
      "streaming.refinementFocus": focus,
    }),
    cesiumContext,
  );
  assert.deepEqual(plan.constructorOptions, {
    url: "https://example.test/data.copc.laz",
    backend: "rust",
    streaming: { maxNodes: 16, maxScreenSpaceError: 5 },
  });
  assert.equal(
    Object.hasOwn(plan.constructorOptions.streaming, "screenSpaceErrorHysteresis"),
    false,
  );
  assert.deepEqual(plan.hostOptions, { "renderer.engine": "cesium" });
  assert.deepEqual(plan.runtimeOperations, [
    {
      method: "setStyle",
      kind: "patch",
      argument: {
        colorMode: "elevation",
        classificationFilter: { include: [2, 6] },
      },
      rollbackArgument: { colorMode: undefined, classificationFilter: undefined },
      optionIds: ["rendering.colorMode", "style.classificationFilter"],
    },
    {
      method: "setRefinementFocus",
      kind: "argument",
      argument: focus,
      rollbackArgument: undefined,
      optionIds: ["streaming.refinementFocus"],
    },
  ]);
});

test("elevation ramps restyle Cesium and rebuild Three using the public option names", () => {
  const elevationRange = { min: -25, max: 1200 };
  const elevationStyle = {
    interpolation: "step",
    palette: [
      { position: 0, color: { red: 0, green: 0.1, blue: 0.4, alpha: 0.25 } },
      { position: 1, color: { red: 1, green: 0.2, blue: 0, alpha: 1 } },
    ],
  };
  const configured = validValues({
    "style.elevationRange": elevationRange,
    "style.elevationStyle": elevationStyle,
  });

  const cesium = buildSchemaApplicationPlan(configured, workspaceCesiumContext);
  const styleUpdate = cesium.runtimeOperations.find(({ method }) => method === "setStyle");
  assert.deepEqual(styleUpdate.argument.elevationRange, elevationRange);
  assert.deepEqual(styleUpdate.argument.elevationStyle, elevationStyle);
  assert.deepEqual(styleUpdate.optionIds, [
    "rendering.colorMode",
    "style.elevationRange",
    "style.elevationStyle",
  ]);

  const three = buildSchemaApplicationPlan(
    { ...configured, "renderer.engine": "three" },
    workspaceThreeContext,
  );
  assert.deepEqual(three.constructorOptions.elevationRange, elevationRange);
  assert.deepEqual(three.constructorOptions.elevationStyle, elevationStyle);
  assert.equal(three.runtimeOperations.some(({ method }) => method === "setStyle"), false);

  const reset = buildSchemaApplicationPlan(
    { ...configured, "style.elevationRange": undefined, "style.elevationStyle": undefined },
    workspaceCesiumContext,
    configured,
  );
  const resetUpdate = reset.runtimeOperations.find(({ method }) => method === "setStyle");
  assert.deepEqual(resetUpdate.argument, { elevationRange: null, elevationStyle: null });
  assert.deepEqual(resetUpdate.rollbackArgument, { elevationRange, elevationStyle });
});

test("materializes Cesium pointFields as a Set and replaces the layer for cache policy changes", () => {
  const context = {
    manifest: NPM_0_7_1_MANIFEST,
    renderer: "cesium",
    runtimeCapabilities: NPM_0_7_1_CAPABILITIES,
  };
  const values = validValues({
    "attributes.attributeLoading": "required",
    "attributes.pointFields": ["intensity", "classification"],
    "style.classificationFilter": { include: [2, 6] },
    "cache.coordinateCacheLayout": "E",
    "cache.retainSourceCoordinatesForQueries": true,
  });
  const plan = buildSchemaApplicationPlan(values, context);
  assert.equal(Object.hasOwn(plan.constructorOptions, "pointFields"), false);
  assert.equal(plan.constructorOptions.colorMode, "elevation");
  assert.deepEqual(plan.constructorOptions.classificationFilter, { include: [2, 6] });
  const constructorOptions = materializeWorkbenchConstructorOptions(plan);
  assert.ok(constructorOptions.pointFields instanceof Set);
  assert.deepEqual([...constructorOptions.pointFields], ["intensity", "classification"]);
  assert.equal(constructorOptions.attributeLoading, "required");
  assert.equal(constructorOptions.coordinateCacheLayout, "E");
  assert.equal(constructorOptions.retainSourceCoordinatesForQueries, true);

  const changedLayout = buildSchemaApplicationPlan(
    { ...values, "cache.coordinateCacheLayout": "A" },
    context,
    values,
  );
  assert.equal(changedLayout.requiresLayerReplacement, true);
  assert.equal(
    Object.hasOwn(materializeWorkbenchConstructorOptions(changedLayout), "retainSourceCoordinatesForQueries"),
    false,
  );
});

test("seeds a required-loading Cesium Dimension ramp into constructor and runtime styles", () => {
  const dimension = {
    name: "scanAngle",
    range: { min: -90, max: 90 },
    palette: [
      { position: 0, color: { red: 0, green: 0.2, blue: 1, alpha: 0.9 } },
      { position: 1, color: { red: 1, green: 0.1, blue: 0, alpha: 0.9 } },
    ],
  };
  const plan = buildSchemaApplicationPlan(validValues({
    "rendering.colorMode": "dimension",
    "style.dimension": dimension,
    "attributes.extraDimensions": ["scanAngle"],
    "attributes.attributeLoading": "required",
  }), workspaceCesiumContext);

  assert.equal(plan.constructorOptions.attributeLoading, "required");
  assert.equal(plan.constructorOptions.colorMode, "dimension");
  assert.deepEqual(plan.constructorOptions.dimension, dimension);
  assert.deepEqual(plan.runtimeOperations, [{
    method: "setStyle",
    kind: "patch",
    argument: { colorMode: "dimension", dimension },
    rollbackArgument: { colorMode: undefined, dimension: undefined },
    optionIds: ["rendering.colorMode", "style.dimension"],
  }]);
});

test("seeds a required-loading Cesium numeric filter into constructor and runtime styles", () => {
  const dimensionFilter = { name: "Intensity", min: 25, max: 500 };
  const plan = buildSchemaApplicationPlan(validValues({
    "rendering.colorMode": "elevation",
    "style.dimensionFilter": dimensionFilter,
    "attributes.attributeLoading": "required",
  }), workspaceCesiumContext);

  assert.equal(plan.constructorOptions.attributeLoading, "required");
  assert.equal(plan.constructorOptions.colorMode, "elevation");
  assert.deepEqual(plan.constructorOptions.dimensionFilter, dimensionFilter);
  assert.deepEqual(plan.runtimeOperations, [{
    method: "setStyle",
    kind: "patch",
    argument: { colorMode: "elevation", dimensionFilter },
    rollbackArgument: { colorMode: undefined, dimensionFilter: undefined },
    optionIds: ["rendering.colorMode", "style.dimensionFilter"],
  }]);
});

test("recreates required-loading Cesium when an Intensity style or filter needs a missing field", () => {
  const dimensionFilter = { name: "Intensity", min: 25, max: 500 };
  const dimensionStyle = {
    name: "Intensity",
    range: { min: 0, max: 65_535 },
    palette: [
      { position: 0, color: { red: 0, green: 0.2, blue: 1, alpha: 0.9 } },
      { position: 1, color: { red: 1, green: 0.1, blue: 0, alpha: 0.9 } },
    ],
  };
  const requiredRgb = validValues({
    "rendering.colorMode": "rgb",
    "attributes.attributeLoading": "required",
    "attributes.pointFields": [],
  });
  assert.equal(configuredLayerLoadsIntensity(requiredRgb, workspaceCesiumContext), false);

  const needsRamp = buildSchemaApplicationPlan({
    ...requiredRgb,
    "rendering.colorMode": "dimension",
    "style.dimension": dimensionStyle,
  }, workspaceCesiumContext, requiredRgb);
  assert.equal(needsRamp.requiresLayerReplacement, true);
  assert.ok(needsRamp.runtimeOperations.some((operation) =>
    operation.method === "setStyle" &&
    operation.argument.colorMode === "dimension" &&
    operation.argument.dimension?.name === "Intensity",
  ));

  const needsIntensity = buildSchemaApplicationPlan({
    ...requiredRgb,
    "style.dimensionFilter": dimensionFilter,
  }, workspaceCesiumContext, requiredRgb);
  assert.equal(needsIntensity.requiresLayerReplacement, true);
  assert.deepEqual(needsIntensity.constructorOptions.dimensionFilter, dimensionFilter);
  assert.ok(needsIntensity.runtimeOperations.some((operation) =>
    operation.method === "setStyle" &&
    operation.argument.dimensionFilter?.name === "Intensity",
  ));

  const intensityAlreadySelected = validValues({
    "rendering.colorMode": "rgb",
    "attributes.attributeLoading": "required",
    "attributes.pointFields": ["intensity"],
  });
  assert.equal(configuredLayerLoadsIntensity(intensityAlreadySelected, workspaceCesiumContext), true);
  const rampRuntimeUpdate = buildSchemaApplicationPlan({
    ...intensityAlreadySelected,
    "rendering.colorMode": "dimension",
    "style.dimension": dimensionStyle,
  }, workspaceCesiumContext, intensityAlreadySelected);
  assert.equal(rampRuntimeUpdate.requiresLayerReplacement, false);

  const runtimeUpdate = buildSchemaApplicationPlan({
    ...intensityAlreadySelected,
    "style.dimensionFilter": dimensionFilter,
  }, workspaceCesiumContext, intensityAlreadySelected);
  assert.equal(runtimeUpdate.requiresLayerReplacement, false);
  assert.deepEqual(runtimeUpdate.runtimeOperations, [{
    method: "setStyle",
    kind: "patch",
    argument: { dimensionFilter },
    rollbackArgument: { dimensionFilter: null },
    optionIds: ["style.dimensionFilter"],
  }]);

  const intensityModeAlreadySelected = validValues({
    "rendering.colorMode": "intensity",
    "attributes.attributeLoading": "required",
  });
  const modeHasField = buildSchemaApplicationPlan({
    ...intensityModeAlreadySelected,
    "style.dimensionFilter": dimensionFilter,
  }, workspaceCesiumContext, intensityModeAlreadySelected);
  assert.equal(modeHasField.requiresLayerReplacement, false);
});

test("conditional settings stay out of constructor options when their condition is false", () => {
  const plan = buildSchemaApplicationPlan(
    validValues({
      "rendering.pointSizeMode": "fixed",
      "rendering.minPointSize": 4,
      "rendering.maxPointSize": 12,
    }),
    cesiumContext,
  );
  assert.equal(Object.hasOwn(plan.constructorOptions, "minPointSize"), false);
  assert.equal(Object.hasOwn(plan.constructorOptions, "maxPointSize"), false);
});

test("renderer-specific options are emitted only for the selected supported renderer", () => {
  assert.throws(
    () => buildSchemaApplicationPlan(
      validValues({ "streaming.maxConcurrentNodeLoads": 2 }),
      cesiumContext,
    ),
    /unsupported/,
  );
  const three = buildSchemaApplicationPlan(
    validValues({
      "renderer.engine": "three",
      "streaming.maxConcurrentNodeLoads": 2,
    }),
    { ...cesiumContext, renderer: "cesium" },
  );
  assert.equal(three.renderer, "three");
  assert.equal(three.constructorOptions.streaming.maxConcurrentNodeLoads, 2);
  assert.equal(three.requiresLayerReplacement, true);
});

test("renderer changes stash and restore renderer-exclusive schema values", () => {
  const schemaOnlyValues = {
    "rendering.pointSizeMode": "attenuated",
    "rendering.minPointSize": 2,
    "rendering.maxPointSize": 16,
  };
  const optionIds = Object.keys(schemaOnlyValues);
  const values = validValues({ ...schemaOnlyValues });
  const inactiveValues = new Map();

  values["renderer.engine"] = "three";
  transitionRendererOptionValues(
    values,
    schemaOnlyValues,
    "cesium",
    "three",
    inactiveValues,
    { support: { manifest: NPM_0_6_MANIFEST, runtimeCapabilities: NPM_0_6_CAPABILITIES } },
  );
  for (const id of optionIds) {
    assert.equal(Object.hasOwn(values, id), false, id + " must not reach Three.js");
    assert.equal(Object.hasOwn(schemaOnlyValues, id), false, id + " must leave active schema state");
  }
  assert.equal(inactiveValues.size, 3);

  values["renderer.engine"] = "cesium";
  transitionRendererOptionValues(
    values,
    schemaOnlyValues,
    "three",
    "cesium",
    inactiveValues,
    { support: { manifest: NPM_0_6_MANIFEST, runtimeCapabilities: NPM_0_6_CAPABILITIES } },
  );
  assert.deepEqual(schemaOnlyValues, {
    "rendering.pointSizeMode": "attenuated",
    "rendering.minPointSize": 2,
    "rendering.maxPointSize": 16,
  });
  assert.equal(inactiveValues.size, 0);
});

test("renderer transitions account for package-specific renderer exclusions", () => {
  const optionId = "streaming.maxConcurrentNodeLoads";
  const schemaOnlyValues = { [optionId]: 7 };
  const values = validValues({
    "renderer.engine": "three",
    [optionId]: 7,
  });
  const inactiveValues = new Map();

  transitionRendererOptionValues(
    values,
    schemaOnlyValues,
    "three",
    "cesium",
    inactiveValues,
    { support: { manifest: NPM_0_6_MANIFEST, runtimeCapabilities: NPM_0_6_CAPABILITIES } },
  );
  assert.equal(Object.hasOwn(values, optionId), false);
  assert.equal(Object.hasOwn(schemaOnlyValues, optionId), false);
  assert.equal(inactiveValues.get(optionId).value, 7);

  values["renderer.engine"] = "three";
  transitionRendererOptionValues(
    values,
    schemaOnlyValues,
    "cesium",
    "three",
    inactiveValues,
    { support: { manifest: NPM_0_6_MANIFEST, runtimeCapabilities: NPM_0_6_CAPABILITIES } },
  );
  assert.equal(values[optionId], 7);
  assert.equal(schemaOnlyValues[optionId], 7);
  assert.equal(inactiveValues.has(optionId), false);

  const workspaceValues = validValues({
    "renderer.engine": "three",
    [optionId]: 9,
  });
  transitionRendererOptionValues(
    workspaceValues,
    {},
    "three",
    "cesium",
    new Map(),
    {
      support: {
        manifest: WORKSPACE_CURRENT_MANIFEST,
        runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
      },
    },
  );
  assert.equal(workspaceValues[optionId], 9);
});

test("specialized constructor options are kept out of generic API mapping", () => {
  const plan = buildSchemaApplicationPlan(
    validValues({
      "adapter.backend": "copc-js",
      "attributes.extraDimensions": ["gps-time"],
      "rendering.cesiumPointRenderer": "batched-geometry",
    }),
    cesiumContext,
  );
  assert.equal(Object.hasOwn(plan.constructorOptions, "backend.extraDimensions"), false);
  assert.deepEqual(plan.specializedOptions, [
    {
      optionId: "attributes.extraDimensions",
      handler: "backend-extra-dimensions",
      apiPath: "backend.extraDimensions",
      value: ["gps-time"],
    },
    {
      optionId: "rendering.cesiumPointRenderer",
      handler: "cesium-point-renderer",
      apiPath: "renderer",
      value: "batched-geometry",
    },
  ]);
});

test("specialized Extra Dimensions instantiate the host-selected copc-js backend", () => {
  const plan = buildSchemaApplicationPlan(
    validValues({ "adapter.backend": "copc-js", "attributes.extraDimensions": ["gps-time", "leg_id"] }),
    cesiumContext,
  );
  const factoryCalls = [];
  const backend = resolveSchemaBackendSelection(plan, (options) => {
    factoryCalls.push(options);
    return { type: "configured-copc-js", ...options };
  });

  assert.deepEqual(factoryCalls, [{ backend: "copc-js", extraDimensions: ["gps-time", "leg_id"] }]);
  assert.deepEqual(backend, {
    type: "configured-copc-js",
    backend: "copc-js",
    extraDimensions: ["gps-time", "leg_id"],
  });

  const plainPlan = buildSchemaApplicationPlan(
    validValues({ "adapter.backend": "copc-js" }),
    cesiumContext,
  );
  assert.equal(resolveSchemaBackendSelection(plainPlan, () => {
    throw new Error("The backend factory must not run without specialized options.");
  }), "copc-js");
});

test("specialized Extra Dimensions follow the workspace default when the backend is omitted", () => {
  const values = validValues({
    "attributes.extraDimensions": ["gps-time"],
  });
  delete values["adapter.backend"];
  const plan = buildSchemaApplicationPlan(values, workspaceCesiumContext);
  const backend = resolveSchemaBackendSelection(plan, (options) => options);
  assert.deepEqual(backend, { backend: "rust", extraDimensions: ["gps-time"] });
});

test("runtime style edits avoid layer recreation and reset nullable filters explicitly", async () => {
  const values = validValues({ "style.classificationFilter": { include: [2] } });
  const state = createWorkbenchConfigurationState(values, values);
  const changed = updateWorkbenchConfiguration(
    state,
    {
      "rendering.colorMode": "intensity",
      "style.classificationFilter": null,
    },
    cesiumContext,
  );
  assert.equal(changed.ok, true);

  const calls = [];
  const runtime = {
    setStyle(value) { calls.push(value); },
    setRefinementFocus() {},
  };
  let creations = 0;
  let active = runtime;
  const result = await applyWorkbenchConfiguration(changed.state, cesiumContext, {
    getActiveRuntime: () => active,
    async createRuntime() { creations += 1; return runtime; },
    activateRuntime(candidate) { active = candidate; },
    disposeRuntime() {},
  });
  assert.equal(result.replaced, false);
  assert.equal(creations, 0);
  assert.deepEqual(calls, [{ colorMode: "intensity", classificationFilter: null }]);
  assert.equal(result.state.applied["rendering.colorMode"], "intensity");
  assert.equal(isWorkbenchConfigurationDirty(result.state), false);
});

test("numeric dimension palette and filter edits restyle cached Cesium points", async () => {
  const oldDimension = {
    name: "Intensity",
    range: { min: 0, max: 65_535 },
    palette: [
      { position: 0, color: { red: 0, green: 0.2, blue: 1, alpha: 0.9 } },
      { position: 1, color: { red: 1, green: 0.1, blue: 0, alpha: 0.9 } },
    ],
  };
  const nextDimension = { ...oldDimension, range: { min: 5, max: 100 } };
  const oldFilter = { name: "Intensity", min: 0, max: 65_535 };
  const filter = { name: "Intensity", min: 10, max: 90 };
  const current = validValues({
    "rendering.colorMode": "dimension",
    "style.dimension": oldDimension,
    "style.dimensionFilter": oldFilter,
  });
  const changed = updateWorkbenchConfiguration(
    createWorkbenchConfigurationState(current, current),
    { "style.dimension": nextDimension, "style.dimensionFilter": filter },
    workspaceCesiumContext,
  );
  assert.equal(changed.ok, true);

  const styleCalls = [];
  const runtime = { setStyle(value) { styleCalls.push(value); } };
  let creations = 0;
  const result = await applyWorkbenchConfiguration(changed.state, workspaceCesiumContext, {
    getActiveRuntime: () => runtime,
    async createRuntime() { creations += 1; return runtime; },
    activateRuntime() {},
    disposeRuntime() {},
  });
  assert.equal(result.replaced, false);
  assert.equal(creations, 0);
  assert.deepEqual(styleCalls, [{ dimension: nextDimension, dimensionFilter: filter }]);
  assert.equal(isWorkbenchConfigurationDirty(result.state), false);
});

test("Three.js receives numeric dimension ramps as constructor options without runtime filters", () => {
  const dimension = {
    name: "height",
    range: { min: 0, max: 100 },
    palette: [
      { position: 0, color: { red: 0, green: 0, blue: 1 } },
      { position: 1, color: { red: 1, green: 0, blue: 0 } },
    ],
  };
  const plan = buildSchemaApplicationPlan(validValues({
    "renderer.engine": "three",
    "rendering.colorMode": "dimension",
    "style.dimension": dimension,
  }), workspaceThreeContext);
  assert.equal(plan.constructorOptions.colorMode, "dimension");
  assert.deepEqual(plan.constructorOptions.dimension, dimension);
  assert.deepEqual(plan.runtimeOperations, []);
});

test("opacity and Cesium clipping use runtime operations, including clear, without replacement", async () => {
  const context = {
    manifest: WORKSPACE_CURRENT_MANIFEST,
    renderer: "cesium",
    runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
  };
  const clippingVolume = {
    type: "box",
    coordinateSystem: "wgs84-ecef-meters",
    minimum: [-1_000, -2_000, -3_000],
    maximum: [1_000, 2_000, 3_000],
  };
  const appliedValues = validValues({
    "rendering.opacity": 0.6,
    "filtering.cesiumClippingVolume": clippingVolume,
  });
  const plan = buildSchemaApplicationPlan(appliedValues, context);
  assert.deepEqual(plan.runtimeOperations.slice(-2), [
    {
      method: "setOpacity",
      kind: "argument",
      argument: 0.6,
      rollbackArgument: undefined,
      optionIds: ["rendering.opacity"],
    },
    {
      method: "setClippingVolume",
      kind: "argument",
      argument: clippingVolume,
      rollbackArgument: undefined,
      optionIds: ["filtering.cesiumClippingVolume"],
    },
  ]);

  const state = createWorkbenchConfigurationState(appliedValues, appliedValues);
  const changed = updateWorkbenchConfiguration(state, {
    "rendering.opacity": 0.25,
    "filtering.cesiumClippingVolume": undefined,
  }, context);
  assert.equal(changed.ok, true);
  const calls = [];
  const runtime = {
    setOpacity(value) { calls.push(["setOpacity", value]); },
    setClippingVolume(value) { calls.push(["setClippingVolume", value]); },
  };
  let replacements = 0;
  const result = await applyWorkbenchConfiguration(changed.state, context, {
    getActiveRuntime: () => runtime,
    async createRuntime() { replacements += 1; throw new Error("runtime setters must reuse the active layer"); },
    activateRuntime() {},
    disposeRuntime() {},
  });
  assert.equal(result.replaced, false);
  assert.equal(replacements, 0);
  assert.deepEqual(calls, [
    ["setOpacity", 0.25],
    ["setClippingVolume", undefined],
  ]);
  assert.equal(result.state.applied["rendering.opacity"], 0.25);
  assert.equal(Object.hasOwn(result.state.applied, "filtering.cesiumClippingVolume"), true);
  assert.equal(result.state.applied["filtering.cesiumClippingVolume"], undefined);
});

test("runtime setter failure rolls back attempted operations and leaves applied state unchanged", async () => {
  const oldFocus = { ...focus, center: { x: 0.3, y: 0.7 } };
  const oldValues = validValues({ "streaming.refinementFocus": oldFocus });
  const state = createWorkbenchConfigurationState(oldValues, oldValues);
  const changed = updateWorkbenchConfiguration(
    state,
    { "rendering.colorMode": "rgb", "streaming.refinementFocus": focus },
    cesiumContext,
  );
  assert.equal(changed.ok, true);
  const styleCalls = [];
  const focusCalls = [];
  const runtime = {
    setStyle(value) { styleCalls.push(value); },
    setRefinementFocus(value) {
      focusCalls.push(value);
      if (value?.center?.x === focus.center.x) throw new Error("rejected focus");
    },
  };
  await assert.rejects(
    applyWorkbenchConfiguration(changed.state, cesiumContext, {
      getActiveRuntime: () => runtime,
      async createRuntime() { throw new Error("should reuse runtime"); },
      activateRuntime() {},
      disposeRuntime() {},
    }),
    /previous values were restored/,
  );
  assert.deepEqual(styleCalls, [
    { colorMode: "rgb" },
    { colorMode: "elevation" },
  ]);
  assert.deepEqual(focusCalls, [focus, oldFocus]);
  assert.equal(changed.state.applied["rendering.colorMode"], "elevation");
});

test("constructor changes build and activate a candidate before committing applied state", async () => {
  const pending = validValues({ "streaming.maxNodes": 20 });
  const state = createWorkbenchConfigurationState(pending);
  const calls = [];
  const candidate = {
    setStyle(value) { calls.push(value); },
    setRefinementFocus() {},
  };
  let active;
  let disposed = 0;
  const result = await applyWorkbenchConfiguration(state, cesiumContext, {
    getActiveRuntime: () => active,
    async createRuntime(plan) {
      assert.equal(plan.constructorOptions.streaming.maxNodes, 20);
      return candidate;
    },
    activateRuntime(value, previous) {
      assert.equal(previous, undefined);
      active = value;
    },
    disposeRuntime() { disposed += 1; },
  });
  assert.equal(result.replaced, true);
  assert.equal(result.runtime, candidate);
  assert.equal(result.state.applied["streaming.maxNodes"], 20);
  assert.equal(disposed, 0);
  assert.deepEqual(calls, [{ colorMode: "elevation" }]);
});

test("failed candidate application disposes the candidate and does not commit", async () => {
  const state = createWorkbenchConfigurationState(validValues());
  const candidate = {
    setStyle() { throw new Error("style rejected"); },
    setRefinementFocus() {},
  };
  let disposed = 0;
  await assert.rejects(
    applyWorkbenchConfiguration(state, cesiumContext, {
      getActiveRuntime: () => undefined,
      async createRuntime() { return candidate; },
      activateRuntime() { assert.fail("failed candidate must not activate"); },
      disposeRuntime(value) { assert.equal(value, candidate); disposed += 1; },
    }),
  );
  assert.equal(disposed, 1);
  assert.equal(state.applied, undefined);
});

test("share state uses pending or applied values and excludes source values", () => {
  const applied = validValues({ "rendering.colorMode": "elevation" });
  const state = createWorkbenchConfigurationState(
    { ...applied, "rendering.colorMode": "intensity" },
    applied,
  );
  const pendingParams = serializeWorkbenchConfiguration(state, cesiumContext);
  const appliedParams = serializeWorkbenchConfiguration(state, cesiumContext, "applied");
  assert.equal(pendingParams.get("colorMode"), "intensity");
  assert.equal(appliedParams.get("colorMode"), "elevation");
  assert.equal(pendingParams.has("sourceUrl"), false);
  assert.equal(pendingParams.toString().includes("example.test"), false);

  const restored = restoreWorkbenchConfiguration(
    new URLSearchParams("renderer=cesium&colorMode=rgb&pointSize=bad"),
    cesiumContext,
    applied,
  );
  assert.equal(restored.values["rendering.colorMode"], "rgb");
  assert.equal(restored.values["rendering.pointSize"], 3);
  assert.ok(restored.warnings.some((warning) => /Invalid Point Size/.test(warning)));
});

test("workspace and published package origins retain distinct support and version boundaries", () => {
  assert.throws(
    () => buildSchemaApplicationPlan(
      validValues({ "coordinates.verticalTransform": {} }),
      cesiumContext,
    ),
    /unsupported/,
  );
  assert.throws(
    () => buildSchemaApplicationPlan(
      validValues({ "coordinates.verticalTransform": {} }),
      {
        manifest: WORKSPACE_CURRENT_MANIFEST,
        renderer: "cesium",
        runtimeCapabilities: WORKSPACE_CURRENT_MANIFEST.capabilities,
      },
    ),
    /loaded and verified GTX grid/,
  );
});

test("materializes a host-verified vertical grid as a constructor resource without serializing it", async () => {
  const { createNgaEgm2008ResourceRegistry } = await import(
    "../../workbench/verticalGridResource.ts"
  );
  const { NGA_EGM2008_FILE_BYTES, NGA_EGM2008_GRID_ID, NGA_EGM2008_SHA256 } =
    await import("../../workbench/verticalGridResource.ts");
  const grid = Object.assign(new class { sampleUndulation() { return 0; } }(), {
    gridId: NGA_EGM2008_GRID_ID,
    sha256: NGA_EGM2008_SHA256,
    sourceVerticalCrs: "EPSG:3855",
    targetVerticalCrs: "EPSG:4979",
    horizontalCrs: "EPSG:4326",
    referenceEllipsoid: "WGS84",
    valueUnit: "metre",
    valueConvention: "ellipsoidal-minus-orthometric",
    interpolation: "bilinear",
    noDataValue: null,
    width: 8640,
    height: 4321,
    longitudeOrigin: 0,
    latitudeOrigin: -90,
    longitudeStep: 2.5 / 60,
    latitudeStep: 2.5 / 60,
    encodedByteLength: NGA_EGM2008_FILE_BYTES,
    decodedByteLength: 8640 * 4321 * 4,
    globalLongitudeCoverage: "periodic",
  });
  const registry = createNgaEgm2008ResourceRegistry(async () => grid);
  const loaded = await registry.loadFile({ size: NGA_EGM2008_FILE_BYTES });
  const context = {
    manifest: NPM_0_7_1_MANIFEST,
    renderer: "cesium",
    runtimeCapabilities: NPM_0_7_1_CAPABILITIES,
  };
  const values = validValues({ "coordinates.verticalTransform": loaded });

  assert.deepEqual(validateWorkbenchConfiguration(values, context, undefined, registry.hostValidators).errors, []);
  const plan = buildSchemaApplicationPlan(values, context, undefined, undefined, registry.hostValidators);
  assert.equal(plan.requiresLayerReplacement, true);
  assert.equal(materializeWorkbenchConstructorOptions(plan).verticalTransform, loaded);
  const activeRuntime = { setStyle() {} };
  let constructorResource;
  let activated = false;
  const applied = await applyWorkbenchConfiguration(
    createWorkbenchConfigurationState(values),
    context,
    {
      getActiveRuntime: () => undefined,
      async createRuntime(candidatePlan) {
        constructorResource = materializeWorkbenchConstructorOptions(candidatePlan).verticalTransform;
        return activeRuntime;
      },
      activateRuntime(candidate) { activated = candidate === activeRuntime; },
      disposeRuntime() {},
    },
    undefined,
    registry.hostValidators,
  );
  assert.equal(applied.replaced, true);
  assert.equal(activated, true);
  assert.equal(constructorResource, loaded);
  assert.equal(applied.state.applied["coordinates.verticalTransform"], loaded);
  const shared = serializeWorkbenchConfiguration(
    createWorkbenchConfigurationState(values),
    context,
    "pending",
    undefined,
    registry.hostValidators,
  ).toString();
  assert.doesNotMatch(shared, /verticalGrid|EPSG%3A3855|ab6f8b940/u);
});

test("unverified origin/version manifests fail closed even when their fields look supported", () => {
  assert.throws(
    () => buildSchemaApplicationPlan(
      validValues(),
      {
        ...cesiumContext,
        manifest: { ...NPM_0_6_MANIFEST, version: "0.6.1" },
      },
    ),
    /verified Workbench profile/,
  );
});
