import type {
  SchemaDimensionColorStop,
  SchemaElevationRange,
  SchemaElevationStyle,
} from "../schema/types.ts";
import {
  colorCss,
  createPaletteRows,
  MAX_PALETTE_STOPS,
} from "./dimensionControls.ts";
import {
  defaultWorkbenchTranslate,
  type SchemaSpecialControl,
  type SchemaSpecialControlOptions,
} from "./SchemaOptionPanel.ts";

const DEFAULT_ELEVATION_PALETTE: readonly SchemaDimensionColorStop[] = [
  { position: 0, color: { red: 0.05, green: 0.2, blue: 0.65, alpha: 0.9 } },
  { position: 0.25, color: { red: 0, green: 0.75, blue: 1, alpha: 0.9 } },
  { position: 0.5, color: { red: 0.15, green: 0.75, blue: 0.25, alpha: 0.9 } },
  { position: 0.75, color: { red: 1, green: 0.85, blue: 0.1, alpha: 0.9 } },
  { position: 1, color: { red: 0.85, green: 0.1, blue: 0.05, alpha: 0.9 } },
];

const PRESETS: Readonly<Record<string, readonly SchemaDimensionColorStop[]>> = {
  "blue-white-red": [
    { position: 0, color: { red: 0.13, green: 0.4, blue: 0.67, alpha: 0.9 } },
    { position: 0.5, color: { red: 0.97, green: 0.97, blue: 0.97, alpha: 0.9 } },
    { position: 1, color: { red: 0.7, green: 0.09, blue: 0.17, alpha: 0.9 } },
  ],
  grayscale: [
    { position: 0, color: { red: 0, green: 0, blue: 0, alpha: 0.9 } },
    { position: 1, color: { red: 1, green: 1, blue: 1, alpha: 0.9 } },
  ],
  thermal: [
    { position: 0, color: { red: 0.19, green: 0.07, blue: 0.23, alpha: 0.9 } },
    { position: 0.25, color: { red: 0.27, green: 0.42, blue: 0.89, alpha: 0.9 } },
    { position: 0.5, color: { red: 0.16, green: 0.73, blue: 0.93, alpha: 0.9 } },
    { position: 0.75, color: { red: 0.98, green: 0.91, blue: 0.13, alpha: 0.9 } },
    { position: 1, color: { red: 0.48, green: 0.02, blue: 0.01, alpha: 0.9 } },
  ],
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function currentRange(value: unknown): SchemaElevationRange | undefined {
  if (!isRecord(value)) return undefined;
  return typeof value.min === "number" && typeof value.max === "number"
    ? { min: value.min, max: value.max }
    : undefined;
}

function currentStyle(value: unknown): SchemaElevationStyle | undefined {
  return isRecord(value) ? value as SchemaElevationStyle : undefined;
}

function createElevationRangeControl(
  options: SchemaSpecialControlOptions,
): SchemaSpecialControl {
  const t = options.t ?? defaultWorkbenchTranslate;
  let lastValue: unknown = options.value;
  const root = element("div", "schema-special-elevation-range");
  const row = element("div", "elevation-range-row");
  const minLabel = element("label", "ui-field");
  const minText = document.createTextNode(t("special.elevation.minLabel"));
  minLabel.append(minText);
  const min = element("input");
  min.type = "number";
  min.step = "any";
  min.placeholder = t("special.elevation.minPlaceholder");
  min.setAttribute("aria-label", "Elevation range minimum metres");
  minLabel.append(min);

  const maxLabel = element("label", "ui-field");
  const maxText = document.createTextNode(t("special.elevation.maxLabel"));
  maxLabel.append(maxText);
  const max = element("input");
  max.type = "number";
  max.step = "any";
  max.placeholder = t("special.elevation.maxPlaceholder");
  max.setAttribute("aria-label", "Elevation range maximum metres");
  maxLabel.append(max);
  row.append(minLabel, maxLabel);

  const help = element("p", "field-help");
  help.textContent = t("special.elevation.help");
  const legend = element("p", "field-help elevation-range-legend");
  const reset = element("button", "schema-action");
  reset.type = "button";
  reset.textContent = t("special.elevation.useDatasetRange");
  const onReset = (): void => options.onChange(undefined);
  reset.addEventListener("click", onReset);
  root.append(row, legend, help, reset);

  const setValue = (value: unknown): void => {
    lastValue = value;
    const range = currentRange(value);
    if (document.activeElement !== min) min.value = range ? String(range.min) : "";
    if (document.activeElement !== max) max.value = range ? String(range.max) : "";
    legend.textContent = range
      ? t("special.elevation.legendCustom", { min: range.min, max: range.max })
      : t("special.elevation.legendDefault");
  };
  const update = (): void => {
    if (min.value.trim() === "" && max.value.trim() === "") {
      options.onChange(undefined);
      return;
    }
    options.onChange({
      min: min.value.trim() === "" ? Number.NaN : Number(min.value),
      max: max.value.trim() === "" ? Number.NaN : Number(max.value),
    });
  };
  min.addEventListener("change", update);
  max.addEventListener("change", update);
  setValue(options.value);
  return {
    element: root,
    setValue,
    refreshLocale() {
      minText.nodeValue = t("special.elevation.minLabel");
      min.placeholder = t("special.elevation.minPlaceholder");
      maxText.nodeValue = t("special.elevation.maxLabel");
      max.placeholder = t("special.elevation.maxPlaceholder");
      help.textContent = t("special.elevation.help");
      reset.textContent = t("special.elevation.useDatasetRange");
      setValue(lastValue);
    },
    destroy() {
      min.removeEventListener("change", update);
      max.removeEventListener("change", update);
      reset.removeEventListener("click", onReset);
      root.remove();
    },
  };
}

function midpointStop(
  left: SchemaDimensionColorStop,
  right: SchemaDimensionColorStop,
): SchemaDimensionColorStop {
  const mix = (a: number | undefined, b: number | undefined): number =>
    ((a ?? 0.9) + (b ?? 0.9)) / 2;
  return {
    position: (left.position + right.position) / 2,
    color: {
      red: mix(left.color.red, right.color.red),
      green: mix(left.color.green, right.color.green),
      blue: mix(left.color.blue, right.color.blue),
      alpha: mix(left.color.alpha, right.color.alpha),
    },
  };
}

function presetValue(style: SchemaElevationStyle | undefined): string {
  if (!style) return "adapter-default";
  const palette = style.palette;
  if (!palette) return "custom";
  const key = Object.keys(PRESETS).find((candidate) =>
    JSON.stringify(PRESETS[candidate]) === JSON.stringify(palette),
  );
  return key ?? "custom";
}

function createElevationStyleControl(
  options: SchemaSpecialControlOptions,
): SchemaSpecialControl {
  const t = options.t ?? defaultWorkbenchTranslate;
  let style = currentStyle(options.value);
  let context = options.context;
  const root = element("div", "schema-special-elevation-style");

  const presetLabel = element("label", "ui-field");
  const presetText = document.createTextNode(t("special.elevation.presetLabel"));
  presetLabel.append(presetText);
  const preset = element("select");
  preset.setAttribute("aria-label", "Elevation color preset");
  const presetOptions: Array<{ value: string; key: "special.elevation.preset.default" | "special.elevation.preset.blueWhiteRed" | "special.elevation.preset.grayscale" | "special.elevation.preset.thermal" | "special.elevation.preset.custom"; el: HTMLOptionElement }> = [
    { value: "adapter-default", key: "special.elevation.preset.default", el: new Option(t("special.elevation.preset.default"), "adapter-default") },
    { value: "blue-white-red", key: "special.elevation.preset.blueWhiteRed", el: new Option(t("special.elevation.preset.blueWhiteRed"), "blue-white-red") },
    { value: "grayscale", key: "special.elevation.preset.grayscale", el: new Option(t("special.elevation.preset.grayscale"), "grayscale") },
    { value: "thermal", key: "special.elevation.preset.thermal", el: new Option(t("special.elevation.preset.thermal"), "thermal") },
    { value: "custom", key: "special.elevation.preset.custom", el: new Option(t("special.elevation.preset.custom"), "custom") },
  ];
  for (const item of presetOptions) preset.add(item.el);
  presetLabel.append(preset);

  const interpolationLabel = element("label", "ui-field");
  const interpolationText = document.createTextNode(t("special.elevation.interpolationLabel"));
  interpolationLabel.append(interpolationText);
  const interpolation = element("select");
  interpolation.setAttribute("aria-label", "Elevation ramp interpolation");
  const linearOption = new Option(t("special.elevation.interpolation.linear"), "linear");
  const stepOption = new Option(t("special.elevation.interpolation.step"), "step");
  interpolation.add(linearOption);
  interpolation.add(stepOption);
  interpolationLabel.append(interpolation);

  const legend = element("div", "dimension-ramp-legend");
  legend.setAttribute("role", "img");
  const legendLabel = element("p", "field-help elevation-ramp-legend-label");
  const details = element("details", "dimension-palette-details");
  const summary = element("summary");
  const stops = element("div", "dimension-ramp-stops");
  const add = element("button", "schema-action");
  add.type = "button";
  add.textContent = t("special.elevation.addStop");
  const reset = element("button", "schema-action");
  reset.type = "button";
  reset.textContent = t("special.elevation.resetRamp");
  const actions = element("div", "dimension-editor-actions");
  actions.append(add, reset);
  const note = element("p", "field-help");
  note.textContent = t("special.elevation.stopsNote");
  details.append(summary, note, stops, actions);
  root.append(presetLabel, interpolationLabel, legend, legendLabel, details);

  const palette = (): readonly SchemaDimensionColorStop[] =>
    style?.palette ?? DEFAULT_ELEVATION_PALETTE;
  const renderLegend = (): void => {
    const selectedRange = currentRange(context.values?.["style.elevationRange"]);
    const colors = palette();
    const gradientStops = colors.flatMap((stop, index) => {
      const nextStop = colors[index + 1];
      if (style?.interpolation !== "step" || !nextStop) return [colorCss(stop)];
      return [colorCss(stop), colorCss({ ...stop, position: nextStop.position })];
    });
    legend.style.background = `linear-gradient(to right, ${gradientStops.join(", ")})`;
    const rangeText = selectedRange
      ? `${selectedRange.min}–${selectedRange.max} m`
      : t("special.elevation.datasetBounds");
    legendLabel.textContent = t("special.elevation.rampLegend", { range: rangeText });
    legend.setAttribute("aria-label", `Elevation color ramp · ${legendLabel.textContent}`);
    summary.textContent = t("special.elevation.stopsSummary", { count: palette().length });
    add.disabled = palette().length >= MAX_PALETTE_STOPS;
  };
  const renderPalette = (): void => {
    createPaletteRows(stops, palette(), (nextPalette) => {
      style = { ...(style ?? {}), palette: nextPalette };
      emit();
    }, t);
    renderLegend();
  };
  const emit = (): void => {
    if (!style || Object.keys(style).length === 0) {
      options.onChange(undefined);
      return;
    }
    options.onChange(style);
  };
  const setValue = (value: unknown): void => {
    style = currentStyle(value);
    preset.value = presetValue(style);
    interpolation.value = style?.interpolation ?? "linear";
    renderPalette();
  };
  const onPresetChange = (): void => {
    if (preset.value === "adapter-default") {
      style = undefined;
      options.onChange(undefined);
      return;
    }
    const nextPalette = PRESETS[preset.value];
    if (!nextPalette) return;
    style = { ...(style ?? {}), palette: nextPalette };
    renderPalette();
    emit();
  };
  const onInterpolationChange = (): void => {
    const nextInterpolation = interpolation.value as "linear" | "step";
    if (nextInterpolation === "linear" && style?.palette === undefined) {
      style = undefined;
      renderLegend();
      options.onChange(undefined);
      return;
    }
    style = { ...(style ?? {}), interpolation: nextInterpolation };
    renderLegend();
    emit();
  };
  const onAdd = (): void => {
    const current = palette();
    if (current.length >= MAX_PALETTE_STOPS) return;
    let widestIndex = 0;
    for (let index = 0; index < current.length - 1; index++) {
      if (current[index + 1].position - current[index].position >
        current[widestIndex + 1].position - current[widestIndex].position) {
        widestIndex = index;
      }
    }
    const next = [...current];
    next.splice(widestIndex + 1, 0, midpointStop(current[widestIndex], current[widestIndex + 1]));
    style = { ...(style ?? {}), palette: next };
    renderPalette();
    emit();
  };
  const onReset = (): void => {
    style = undefined;
    options.onChange(undefined);
  };
  preset.addEventListener("change", onPresetChange);
  interpolation.addEventListener("change", onInterpolationChange);
  add.addEventListener("click", onAdd);
  reset.addEventListener("click", onReset);
  setValue(options.value);

  return {
    element: root,
    setValue,
    updateContext(nextContext) {
      context = nextContext;
      renderLegend();
    },
    refreshLocale() {
      presetText.nodeValue = t("special.elevation.presetLabel");
      for (const item of presetOptions) item.el.textContent = t(item.key);
      interpolationText.nodeValue = t("special.elevation.interpolationLabel");
      linearOption.textContent = t("special.elevation.interpolation.linear");
      stepOption.textContent = t("special.elevation.interpolation.step");
      add.textContent = t("special.elevation.addStop");
      reset.textContent = t("special.elevation.resetRamp");
      note.textContent = t("special.elevation.stopsNote");
      renderPalette();
    },
    destroy() {
      preset.removeEventListener("change", onPresetChange);
      interpolation.removeEventListener("change", onInterpolationChange);
      add.removeEventListener("click", onAdd);
      reset.removeEventListener("click", onReset);
      root.remove();
    },
  };
}

/** Shared schema presentation for the public absolute elevation ramp options. */
export function renderElevationRampSpecialControl(
  options: SchemaSpecialControlOptions,
): SchemaSpecialControl | undefined {
  switch (options.option.control) {
    case "elevation-range":
      return createElevationRangeControl(options);
    case "elevation-style":
      return createElevationStyleControl(options);
    default:
      return undefined;
  }
}
