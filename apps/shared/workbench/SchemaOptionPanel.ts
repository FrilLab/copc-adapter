import {
  getAvailableActions,
  getAvailableChoices,
  getAvailableOptions,
  getSupportedOptions,
  isOptionAvailable,
} from "../schema/capabilities.ts";
import { resolveOptionDefault } from "../schema/capabilities.ts";
import { validateOptionValue, validateSchemaValues } from "../schema/validation.ts";
import { OPTION_SCHEMA } from "../schema/options.ts";
import type {
  CapabilityContext,
  SchemaActionDefinition,
  SchemaHostValidators,
  SchemaOption,
  SchemaSection,
} from "../schema/types.ts";
import {
  EN_MESSAGES,
  formatMessage,
  type MessageKey,
} from "../i18n/index.ts";
import { mountSegmentedControl, type UiSegmentOption } from "../ui-controls.ts";

export type WorkbenchMessageTranslator = (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string;

export function defaultWorkbenchTranslate(
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  return formatMessage(EN_MESSAGES[key], params);
}

export type SchemaSpecialControlOptions = {
  readonly option: SchemaOption;
  readonly value: unknown;
  readonly context: CapabilityContext;
  readonly onChange: (value: unknown) => void;
  readonly hostValidators?: SchemaHostValidators;
  readonly t?: WorkbenchMessageTranslator;
  /**
   * Host-owned pointer interaction. This state is deliberately outside the
   * serializable Adapter option value and is available only to the Cesium
   * Focus Lens control.
   */
  readonly followCursor?: {
    readonly enabled: boolean;
    readonly isAvailable: () => boolean;
    readonly isBusy: () => boolean;
    readonly onChange: (enabled: boolean, focus: unknown) => void;
  };
  /** Current selected point in WGS 84 ECEF metres, when the host has one. */
  readonly getSelectedPointEcef?: () => readonly [number, number, number] | undefined;
};

export type SchemaSpecialControl = {
  readonly element: HTMLElement;
  setValue?(value: unknown): void;
  updateContext?(context: CapabilityContext): void;
  refreshAvailability?(): void;
  refreshLocale?(): void;
  setChoices?(choices: readonly { readonly value: string; readonly label: string }[]): void;
  destroy?(): void;
};

export type SchemaOptionTranslator = {
  readonly t?: WorkbenchMessageTranslator;
  readonly section?: (section: SchemaSection, fallback: string) => string;
  readonly optionLabel?: (option: SchemaOption, fallback: string) => string;
  readonly optionDescription?: (option: SchemaOption, fallback: string) => string;
  readonly sliderLabel?: (option: SchemaOption, fallback: string) => string;
  readonly choiceLabel?: (optionId: string, choiceValue: string, fallback: string) => string;
  readonly helpLabel?: () => string;
  readonly booleanLabels?: () => readonly [string, string];
  readonly verticalGridSummary?: () => string;
};

export type SchemaOptionPanelOptions = {
  readonly target: HTMLElement;
  readonly context: CapabilityContext;
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChange: (optionId: string, value: unknown) => void;
  /** Notify the host when a rejected edit changes whether Apply/Load is allowed. */
  readonly onValidationChange?: () => void;
  readonly schema?: readonly SchemaOption[];
  readonly hostValidators?: SchemaHostValidators;
  readonly sections?: readonly SchemaSection[];
  readonly sectionLabels?: Partial<Record<SchemaSection, string>>;
  readonly openSections?: readonly SchemaSection[];
  readonly translator?: SchemaOptionTranslator;
  readonly renderSpecialControl?: (
    options: SchemaSpecialControlOptions,
  ) => SchemaSpecialControl | undefined;
  readonly onAction?: (action: SchemaActionDefinition) => void;
  /** Replace a generic action button with its reusable command UI. */
  readonly renderAction?: (
    action: SchemaActionDefinition,
  ) => SchemaSpecialControl | undefined;
  readonly actionSections?: readonly SchemaSection[];
  /** Host-owned workflows can sit beside the schema-generated options. */
  readonly excludeOptionIds?: readonly string[];
};

export type SchemaOptionPanel = {
  update(options: {
    readonly values: Readonly<Record<string, unknown>>;
    readonly context?: Partial<Omit<CapabilityContext, "values">>;
  }): void;
  setChoices(optionId: string, choices: readonly UiSegmentOption<string>[]): void;
  refreshLocale(): void;
  getValidationErrors(): readonly string[];
  destroy(): void;
};

type MountedOption = {
  readonly option: SchemaOption;
  readonly wrapper: HTMLElement;
  readonly error: HTMLElement;
  readonly input?: HTMLInputElement | HTMLSelectElement;
  readonly segmented?: ReturnType<typeof mountSegmentedControl<string>>;
  readonly specialized?: SchemaSpecialControl;
  readonly availability?: HTMLElement;
  readonly setValue: (value: unknown) => void;
  readonly setChoices?: (choices: readonly UiSegmentOption<string>[]) => void;
  readonly updateLocale?: () => void;
  readonly clearListeners: () => void;
};

const SECTION_LABELS: Readonly<Record<SchemaSection, string>> = {
  source: "Source",
  renderer: "Renderer",
  backend: "Backend",
  style: "Appearance",
  streaming: "Streaming",
  lod: "LoD & Refinement",
  focus: "Focus Lens",
  filtering: "Filtering & Clipping",
  attributes: "Attributes",
  coordinates: "Coordinates",
  performance: "Performance",
  cache: "Cache",
  interaction: "Interaction",
};

const SECTION_ORDER: readonly SchemaSection[] = [
  "source",
  "renderer",
  "backend",
  "style",
  "streaming",
  "lod",
  "focus",
  "filtering",
  "attributes",
  "coordinates",
  "performance",
  "cache",
  "interaction",
];

/**
 * Find a supported mount context, including options exposed by a different
 * selectable backend. Controls are mounted once; refresh controls visibility
 * using the active configuration.
 */
function getOptionMountContext(
  context: CapabilityContext,
  option: SchemaOption,
  schema: readonly SchemaOption[],
): CapabilityContext | undefined {
  const supportsOption = (candidate: CapabilityContext): boolean =>
    getSupportedOptions(candidate, schema).some(({ id }) => id === option.id);
  const backendOption = schema.find(({ id }) => id === "adapter.backend");
  const renderers = [
    context.renderer,
    ...option.renderers.filter((renderer) => renderer !== context.renderer),
  ];

  for (const renderer of renderers) {
    const candidate = { ...context, renderer };
    if (supportsOption(candidate)) return candidate;
    if (!option.backendCapabilities || !backendOption) continue;
    for (const { value: backend } of getAvailableChoices(backendOption, candidate, schema)) {
      const backendContext = {
        ...candidate,
        values: { ...candidate.values, "adapter.backend": backend },
      };
      if (supportsOption(backendContext)) return backendContext;
    }
  }
  return undefined;
}

function supportedOnAnyRenderer(
  context: CapabilityContext,
  option: SchemaOption,
  schema: readonly SchemaOption[],
): boolean {
  return option.renderers.some((renderer) =>
    getSupportedOptions({ ...context, renderer }, schema).some(({ id }) => id === option.id),
  );
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  if (className) result.className = className;
  return result;
}

function helpDisclosure(
  text: string,
  helpLabel = "Help",
): {
  readonly element: HTMLDetailsElement;
  readonly summary: HTMLElement;
  readonly content: HTMLParagraphElement;
} {
  const disclosure = element("details", "schema-option__description");
  const summary = element("summary");
  summary.textContent = helpLabel;
  const content = element("p", "schema-option__description-text");
  content.textContent = text;
  disclosure.append(summary, content);
  return { element: disclosure, summary, content };
}

function optionInputId(option: SchemaOption): string {
  return option.presentation?.inputId ??
    option.presentation?.controlId ??
    "workbench-option-" + option.id.replace(/[^a-z0-9-]+/giu, "-");
}

function numericDisplayValue(option: SchemaOption, value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  const scale = option.presentation?.displayScale;
  const display = scale ? value / scale.factor : value;
  return String(Number(display.toFixed(scale?.fractionDigits ?? 12)));
}

function numericCanonicalValue(option: SchemaOption, value: number): number {
  return value * (option.presentation?.displayScale?.factor ?? 1);
}

function mountGenericOption(
  option: SchemaOption,
  value: unknown,
  choices: readonly UiSegmentOption<string>[],
  getContext: () => CapabilityContext,
  onChange: (value: unknown) => void,
  onInvalidEdit: (errors: readonly string[]) => void,
  hostValidators: SchemaHostValidators | undefined,
  schema: readonly SchemaOption[],
  translator?: SchemaOptionTranslator,
): MountedOption {
  const translateLabel = (): string =>
    translator?.optionLabel?.(option, option.label) ?? option.label;
  const translateDesc = (): string =>
    translator?.optionDescription?.(option, option.description) ?? option.description;
  const translateHelp = (): string =>
    translator?.helpLabel?.() ?? "Help";
  const translateChoices = (
    items: readonly UiSegmentOption<string>[],
  ): UiSegmentOption<string>[] =>
    items.map(({ value: itemValue, label: itemLabel, disabled, title }) => ({
      value: itemValue,
      label: translator?.choiceLabel?.(option.id, itemValue, itemLabel) ?? itemLabel,
      ...(disabled === undefined ? {} : { disabled }),
      ...(title === undefined ? {} : { title }),
    }));
  const booleanChoices = (): UiSegmentOption<string>[] => {
    const [onLabel, offLabel] = translator?.booleanLabels?.() ?? ["On", "Off"];
    return [
      { value: "true", label: onLabel },
      { value: "false", label: offLabel },
    ];
  };

  const wrapper = element("div", "schema-option");
  wrapper.dataset.optionId = option.id;
  if (option.presentation?.containerId) wrapper.id = option.presentation.containerId;
  const label = element("label", "ui-field");
  label.htmlFor = optionInputId(option);
  const labelTextNode = document.createTextNode(translateLabel());
  label.append(labelTextNode);
  const description = helpDisclosure(translateDesc(), translateHelp());
  const error = element("span", "schema-option__error");
  error.setAttribute("role", "status");
  error.hidden = true;
  const listeners: Array<() => void> = [];
  let sliderLabelEl: HTMLLabelElement | undefined;
  let sliderInputEl: HTMLInputElement | undefined;

  const report = (next: unknown): void => {
    const context = getContext();
    const localErrors = validateOptionValue(option, next, hostValidators, context);
    const currentValues = { ...context.values, [option.id]: next };
    const groupErrors = validateSchemaValues(
      currentValues,
      context,
      schema,
      hostValidators,
      { requireRequired: false },
    );
    const relevant = groupErrors.filter((message) =>
      message.startsWith(option.label + " ") ||
      message.includes(option.label + " and ") ||
      message.includes(" and " + option.label),
    );
    const messages = [...new Set([...localErrors, ...relevant])];
    onInvalidEdit(localErrors);
    error.textContent = messages.join(" ");
    error.hidden = messages.length === 0;
    if (input) {
      if (messages.length) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    // Keep an invalid edit in the control so it can explain the error, but do
    // not let it enter the pending adapter configuration. A later sync from a
    // valid edit restores the last accepted value.
    if (localErrors.length === 0) onChange(next);
  };

  let input: HTMLInputElement | HTMLSelectElement | undefined;
  let segmented: ReturnType<typeof mountSegmentedControl<string>> | undefined;
  let specialized: SchemaSpecialControl | undefined;
  let setChoices: MountedOption["setChoices"];
  let setValue: MountedOption["setValue"];

  if (option.presentation?.widget === "segmented") {
    const group = element("div", "schema-option__segmented");
    group.id = option.presentation.controlId ?? "";
    wrapper.append(label, group, description.element, error);
    const optionChoices = option.valueType === "boolean"
      ? booleanChoices()
      : translateChoices(choices);
    segmented = mountSegmentedControl(group, {
      label: option.presentation.ariaLabel ?? option.label,
      value: option.valueType === "boolean"
        ? String(value === true)
        : typeof value === "string"
          ? value
          : optionChoices[0]?.value ?? "",
      choices: optionChoices,
      onChange: (next) => report(option.valueType === "boolean" ? next === "true" : next),
    });
    setValue = (next) => {
      if (option.valueType === "boolean") segmented?.setValue(String(next === true));
      else if (typeof next === "string") segmented?.setValue(next);
    };
    setChoices = (next) => {
      if (option.valueType === "boolean") {
        segmented?.setOptions(booleanChoices());
        return;
      }
      segmented?.setOptions(translateChoices(next));
    };
  } else if (option.control === "select" || option.control === "renderer" || option.control === "cesium-renderer") {
    const select = element("select");
    select.id = optionInputId(option);
    select.setAttribute("aria-label", option.presentation?.ariaLabel ?? option.label);
    select.title = translateDesc();
    for (const choice of translateChoices(choices)) select.add(new Option(choice.label, choice.value));
    const onSelect = (): void => report(select.value);
    select.addEventListener("change", onSelect);
    listeners.push(() => select.removeEventListener("change", onSelect));
    input = select;
    wrapper.append(label, select, description.element, error);
    setValue = (next) => {
      select.value = typeof next === "string" ? next : "";
    };
    setChoices = (next) => {
      const previous = select.value;
      const localized = translateChoices(next);
      select.replaceChildren(...localized.map(({ value: itemValue, label: itemLabel }) => new Option(itemLabel, itemValue)));
      select.value = localized.some(({ value: itemValue }) => itemValue === previous)
        ? previous
        : "";
    };
  } else if (option.control === "number") {
    const numberInput = element("input");
    numberInput.id = optionInputId(option);
    numberInput.type = "number";
    numberInput.inputMode = option.valueType === "integer" ? "numeric" : "decimal";
    numberInput.step = option.valueType === "integer" ? "1" : "any";
    numberInput.setAttribute("aria-label", option.presentation?.ariaLabel ?? option.label);
    numberInput.title = translateDesc();
    const rules = option.validation.kind === "number" ? option.validation : undefined;
    if (rules?.minimum !== undefined) numberInput.min = String(rules.minimum + (rules.minimumExclusive ? Number.EPSILON : 0));
    if (rules?.maximum !== undefined) numberInput.max = String(rules.maximum - (rules.maximumExclusive ? Number.EPSILON : 0));
    const onInput = (): void => {
      if (numberInput.value.trim() === "") {
        report(undefined);
        return;
      }
      const displayed = Number(numberInput.value);
      report(Number.isFinite(displayed) ? numericCanonicalValue(option, displayed) : displayed);
    };
    numberInput.addEventListener("change", onInput);
    listeners.push(() => numberInput.removeEventListener("change", onInput));
    input = numberInput;
    wrapper.append(label, numberInput);
    if (option.presentation?.displayScale) {
      const unit = element("span", "schema-option__unit");
      unit.textContent = option.presentation.displayScale.unit;
      wrapper.append(unit);
    }
    if (option.presentation?.slider) {
      const slider = element("input", "schema-option__slider");
      slider.type = "range";
      slider.id = option.presentation.slider.id;
      slider.min = String(option.presentation.slider.minimum);
      slider.max = String(option.presentation.slider.maximum);
      slider.step = String(option.presentation.slider.step);
      const translatedSliderLabel =
        translator?.sliderLabel?.(option, option.presentation.slider.label) ??
        option.presentation.slider.label;
      slider.setAttribute("aria-label", translatedSliderLabel);
      const sliderLabel = element("label", "schema-option__slider-label");
      sliderLabel.htmlFor = slider.id;
      sliderLabel.textContent = translatedSliderLabel;
      sliderLabelEl = sliderLabel;
      sliderInputEl = slider;
      const sliderWrap = element("div", "schema-option__slider-wrap");
      sliderWrap.append(sliderLabel, slider);
      wrapper.append(sliderWrap);
      const onSliderPreview = (): void => {
        numberInput.value = slider.value;
      };
      const onSliderCommit = (): void => onInput();
      slider.addEventListener("input", onSliderPreview);
      slider.addEventListener("change", onSliderCommit);
      listeners.push(() => slider.removeEventListener("input", onSliderPreview));
      listeners.push(() => slider.removeEventListener("change", onSliderCommit));
      const previousSetValue = (next: unknown): void => {
        const displayValue = numericDisplayValue(option, next);
        if (document.activeElement !== numberInput) numberInput.value = displayValue;
        const parsed = Number(displayValue);
        slider.disabled = !Number.isFinite(parsed) || parsed < Number(slider.min) || parsed > Number(slider.max);
        if (Number.isFinite(parsed) && !slider.disabled) slider.value = displayValue;
      };
      setValue = previousSetValue;
    } else {
      setValue = (next) => {
        if (document.activeElement !== numberInput) numberInput.value = numericDisplayValue(option, next);
      };
    }
    wrapper.append(description.element, error);
  } else if (option.control === "toggle") {
    const checkbox = element("input");
    checkbox.id = optionInputId(option);
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", option.presentation?.ariaLabel ?? option.label);
    checkbox.title = translateDesc();
    const onToggle = (): void => report(checkbox.checked);
    checkbox.addEventListener("change", onToggle);
    listeners.push(() => checkbox.removeEventListener("change", onToggle));
    input = checkbox;
    label.classList.add("ui-field--inline");
    label.prepend(checkbox);
    wrapper.append(label, description.element, error);
    setValue = (next) => { checkbox.checked = next === true; };
  } else if (option.control === "attribute-selection") {
    const textInput = element("input");
    textInput.id = optionInputId(option);
    textInput.type = "text";
    textInput.placeholder = "dimension_a, dimension_b or *";
    textInput.setAttribute("aria-label", option.label);
    textInput.title = translateDesc();
    const onInput = (): void => {
      const raw = textInput.value.trim();
      report(raw === "" ? undefined : raw === "*" ? "*" : raw.split(/[\s,]+/u));
    };
    textInput.addEventListener("change", onInput);
    listeners.push(() => textInput.removeEventListener("change", onInput));
    input = textInput;
    wrapper.append(label, textInput, description.element, error);
    setValue = (next) => {
      textInput.value = Array.isArray(next) ? next.join(", ") : typeof next === "string" ? next : "";
    };
  } else {
    throw new TypeError(`Schema control ${option.control} requires a shared specialized renderer.`);
  }

  if (option.control === "number" && !setValue) {
    throw new TypeError(`Numeric option ${option.id} has no value synchronizer.`);
  }
  setValue?.(value);
  return {
    option,
    wrapper,
    error,
    ...(input ? { input } : {}),
    ...(segmented ? { segmented } : {}),
    ...(specialized ? { specialized } : {}),
    setValue: setValue ?? (() => undefined),
    ...(setChoices ? { setChoices } : {}),
    updateLocale: () => {
      labelTextNode.nodeValue = translateLabel();
      description.summary.textContent = translateHelp();
      description.content.textContent = translateDesc();
      if (input) input.title = translateDesc();
      if (sliderLabelEl && sliderInputEl && option.presentation?.slider) {
        const nextSliderLabel =
          translator?.sliderLabel?.(option, option.presentation.slider.label) ??
          option.presentation.slider.label;
        sliderLabelEl.textContent = nextSliderLabel;
        sliderInputEl.setAttribute("aria-label", nextSliderLabel);
      }
      if (option.presentation?.widget === "segmented" && option.valueType === "boolean") {
        segmented?.setOptions(booleanChoices());
      }
    },
    clearListeners: () => {
      listeners.forEach((remove) => remove());
      segmented?.destroy();
      specialized?.destroy?.();
    },
  };
}

/** Mount schema-described settings once and update values without remounting controls. */
export function mountSchemaOptionPanel(options: SchemaOptionPanelOptions): SchemaOptionPanel {
  const schema: readonly SchemaOption[] = options.schema ?? OPTION_SCHEMA;
  const sectionSet = new Set(options.sections ?? SECTION_ORDER);
  const excludedOptionIds = new Set(options.excludeOptionIds ?? []);
  const openSections = new Set(options.openSections ?? ["source", "renderer", "backend", "style"]);
  const sections = new Map<SchemaSection, HTMLDetailsElement>();
  const sectionSummaries = new Map<SchemaSection, HTMLElement>();
  const mounted = new Map<string, MountedOption>();
  const translator = options.translator;
  const resolveSectionLabel = (section: SchemaSection): string => {
    const fallback = options.sectionLabels?.[section] ?? SECTION_LABELS[section];
    return translator?.section?.(section, fallback) ?? fallback;
  };
  const invalidEditErrors = new Map<string, readonly string[]>();
  const actionButtons: Array<{ action: SchemaActionDefinition; button: HTMLButtonElement }> = [];
  const actionControls: Array<{
    readonly action: SchemaActionDefinition;
    readonly control: SchemaSpecialControl;
  }> = [];
  const choiceOverrides = new Map<string, readonly UiSegmentOption<string>[]>();
  let context: CapabilityContext = { ...options.context, values: options.values };
  let values = options.values;

  const recordInvalidEdit = (optionId: string, errors: readonly string[]): void => {
    const previous = invalidEditErrors.get(optionId) ?? [];
    if (previous.length === errors.length && previous.every((error, index) => error === errors[index])) {
      return;
    }
    if (errors.length > 0) invalidEditErrors.set(optionId, [...errors]);
    else invalidEditErrors.delete(optionId);
    options.onValidationChange?.();
  };

  for (const option of schema) {
    if (excludedOptionIds.has(option.id)) continue;
    if (!sectionSet.has(option.section)) continue;
    const controlContext = getOptionMountContext(context, option, schema);
    if (!controlContext && !option.packageUnavailableMessage) continue;
    let section = sections.get(option.section);
    if (!section) {
      section = element("details", "schema-control-section");
      section.dataset.section = option.section;
      section.open = openSections.has(option.section);
      const summary = element("summary");
      summary.textContent = resolveSectionLabel(option.section);
      sectionSummaries.set(option.section, summary);
      section.append(summary);
      sections.set(option.section, section);
    }

    if (!controlContext) {
      const wrapper = element("div", "schema-option schema-option--unavailable");
      wrapper.dataset.optionId = option.id;
      const label = element("strong", "schema-option__label");
      label.textContent = option.label;
      const message = element("span", "schema-option__availability");
      message.setAttribute("role", "note");
      message.textContent = `${context.manifest.origin}@${context.manifest.version}: ${option.packageUnavailableMessage ?? "This adapter package does not expose this option."}`;
      wrapper.append(label, message);
      section.append(wrapper);
      continue;
    }

    let control: MountedOption;
    const choices = getAvailableChoices(option, controlContext, schema);
    try {
      control = mountGenericOption(
        option,
        values[option.id] !== undefined
          ? values[option.id]
          : resolveOptionDefault(option.id, context.manifest, new Set(), schema, values),
        choices,
        () => context,
        (value) => options.onChange(option.id, value),
        (errors) => recordInvalidEdit(option.id, errors),
        options.hostValidators,
        schema,
        translator,
      );
    } catch (error) {
      if (!options.renderSpecialControl) throw error;
      let specializedControl: SchemaSpecialControl | undefined;
      const specialized = options.renderSpecialControl({
        option,
        value: values[option.id] !== undefined
          ? values[option.id]
          : resolveOptionDefault(option.id, context.manifest, new Set(), schema, values),
        context: controlContext,
        ...(translator?.t ? { t: translator.t } : {}),
        onChange: (value) => {
          const localErrors = validateOptionValue(option, value, options.hostValidators, context);
          const valuesWithChange = { ...context.values, [option.id]: value };
          const groupErrors = validateSchemaValues(
            valuesWithChange,
            context,
            schema,
            options.hostValidators,
            { requireRequired: false },
          ).filter((message) =>
            message.startsWith(option.label + " ") ||
            message.includes(option.label + " and ") ||
            message.includes(" and " + option.label),
          );
          const messages = [...new Set([...localErrors, ...groupErrors])];
          recordInvalidEdit(option.id, localErrors);
          errorText.textContent = messages.join(" ");
          errorText.hidden = messages.length === 0;
          if (messages.length) specializedControl?.element.setAttribute("aria-invalid", "true");
          else specializedControl?.element.removeAttribute("aria-invalid");
          if (localErrors.length === 0) options.onChange(option.id, value);
        },
        hostValidators: options.hostValidators,
      });
      if (!specialized) throw error;
      specializedControl = specialized;
      const wrapper = element("div", "schema-option");
      wrapper.dataset.optionId = option.id;
      const description = helpDisclosure(
        translator?.optionDescription?.(option, option.description) ?? option.description,
        translator?.helpLabel?.() ?? "Help",
      );
      const errorText = element("span", "schema-option__error");
      errorText.hidden = true;
      errorText.setAttribute("role", "status");
      let verticalGridSummaryEl: HTMLElement | undefined;
      if (option.id === "coordinates.verticalTransform") {
        const advanced = element("details", "schema-option__advanced-resource");
        const summary = element("summary");
        summary.textContent = translator?.verticalGridSummary?.() ?? "Advanced · validated vertical grid";
        verticalGridSummaryEl = summary;
        advanced.append(summary, specialized.element);
        wrapper.append(advanced, description.element, errorText);
      } else {
        wrapper.append(specialized.element, description.element, errorText);
      }
      const availability = option.rendererUnavailableMessage
        ? element("span", "schema-option__availability")
        : undefined;
      if (availability) {
        availability.setAttribute("role", "note");
        availability.hidden = true;
        wrapper.append(availability);
      }
      control = {
        option,
        wrapper,
        error: errorText,
        specialized,
        ...(availability ? { availability } : {}),
        setValue: (value) => specialized.setValue?.(value),
        ...(specialized.setChoices ? { setChoices: specialized.setChoices } : {}),
        updateLocale: () => {
          description.summary.textContent = translator?.helpLabel?.() ?? "Help";
          description.content.textContent =
            translator?.optionDescription?.(option, option.description) ?? option.description;
          if (verticalGridSummaryEl) {
            verticalGridSummaryEl.textContent =
              translator?.verticalGridSummary?.() ?? "Advanced · validated vertical grid";
          }
          specialized.refreshLocale?.();
        },
        clearListeners: () => specialized.destroy?.(),
      };
    }
    section.append(control.wrapper);
    mounted.set(option.id, control);
  }

  const actionSections = new Set(options.actionSections ?? ["source", "coordinates"]);
  for (const action of getAvailableActions(context)) {
    if (!sectionSet.has(action.section) || !actionSections.has(action.section)) continue;
    let section = sections.get(action.section);
    if (!section) {
      section = element("details", "schema-control-section");
      section.dataset.section = action.section;
      section.open = openSections.has(action.section);
      const summary = element("summary");
      summary.textContent = resolveSectionLabel(action.section);
      sectionSummaries.set(action.section, summary);
      section.append(summary);
      sections.set(action.section, section);
    }
    const customControl = options.renderAction?.(action);
    if (customControl) {
      actionControls.push({ action, control: customControl });
      section.append(customControl.element);
      continue;
    }
    if (!options.onAction) continue;
    const button = element("button", "schema-action");
    button.type = "button";
    button.dataset.actionId = action.id;
    button.textContent = action.label;
    button.title = action.description;
    button.addEventListener("click", () => options.onAction?.(action));
    actionButtons.push({ action, button });
    section.append(button);
  }

  const orderedSections = [...sectionSet]
    .sort((left, right) => SECTION_ORDER.indexOf(left) - SECTION_ORDER.indexOf(right))
    .flatMap((section) => sections.has(section) ? [sections.get(section)!] : []);
  options.target.replaceChildren(...orderedSections);

  const refresh = (): void => {
    const available = new Set(getAvailableOptions({ ...context, values }, schema).map(({ id }) => id));
    const schemaValidationErrors = validateSchemaValues(
      values,
      context,
      schema,
      options.hostValidators,
      { requireRequired: false },
    );
    let clearedHiddenEdit = false;
    for (const [id, control] of mounted) {
      const isSupported = getSupportedOptions(context, schema).some(({ id: candidate }) => candidate === id);
      const rendererUnavailable = !isSupported &&
        Boolean(control.option.rendererUnavailableMessage) &&
        supportedOnAnyRenderer(context, control.option, schema);
      const isVisible = available.has(id) && isOptionAvailable(control.option, { ...context, values }, schema);
      control.wrapper.hidden = !isSupported && !rendererUnavailable || (isSupported && !isVisible);
      control.wrapper.inert = rendererUnavailable;
      if (control.availability) {
        control.availability.textContent = control.option.rendererUnavailableMessage ?? "";
        control.availability.hidden = !rendererUnavailable;
      }
      if ((!isSupported && !rendererUnavailable || (isSupported && !isVisible)) && invalidEditErrors.delete(id)) {
        clearedHiddenEdit = true;
      }
      const choices = choiceOverrides.get(id) ?? getAvailableChoices(control.option, context, schema);
      control.setChoices?.(choices);
      control.specialized?.updateContext?.({ ...context, values });
      control.setValue(values[id] !== undefined
        ? values[id]
        : resolveOptionDefault(id, context.manifest, new Set(), schema, values));
      const validationErrors = values[id] === undefined
        ? []
        : validateOptionValue(control.option, values[id], options.hostValidators, { ...context, values });
      validationErrors.push(
        ...schemaValidationErrors.filter((message) =>
          message.startsWith(control.option.label + " ") ||
          message.includes(control.option.label + " and ") ||
          message.includes(" and " + control.option.label),
        ),
      );
      if (control.input) {
        if (validationErrors.length) control.input.setAttribute("aria-invalid", "true");
        else control.input.removeAttribute("aria-invalid");
      }
      const availableChoiceValues = new Set(
        (choiceOverrides.get(id) ?? getAvailableChoices(control.option, context, schema))
          .filter((choice) => !("disabled" in choice && choice.disabled))
          .map(({ value }) => value),
      );
      const unavailableChoice =
        typeof values[id] === "string" &&
        control.option.choices !== undefined &&
        !availableChoiceValues.has(values[id] as string);
      if (unavailableChoice) {
        validationErrors.push(
          control.option.label + " choice " + String(values[id]) + " is unavailable in the active runtime.",
        );
      }
      const messages = [
        ...(invalidEditErrors.get(id) ?? []),
        ...validationErrors,
      ];
      control.error.textContent = [...new Set(messages)].join(" ");
      control.error.hidden = messages.length === 0;
    }
    for (const { action, button } of actionButtons) {
      button.disabled = !getAvailableActions(context).some(({ id }) => id === action.id);
    }
    for (const { action, control } of actionControls) {
      const available = getAvailableActions(context).some(({ id }) => id === action.id);
      control.element.hidden = !available;
    }
    if (clearedHiddenEdit) options.onValidationChange?.();
  };
  refresh();

  return {
    update(next) {
      invalidEditErrors.clear();
      values = next.values;
      context = { ...context, ...next.context, values };
      refresh();
      options.onValidationChange?.();
    },
    setChoices(optionId, choices) {
      choiceOverrides.set(optionId, choices);
      refresh();
    },
    refreshLocale() {
      for (const [section, summary] of sectionSummaries) {
        summary.textContent = resolveSectionLabel(section);
      }
      for (const control of mounted.values()) {
        control.updateLocale?.();
      }
      refresh();
    },
    getValidationErrors() {
      const errors = validateSchemaValues(values, context, schema, options.hostValidators, {
        requireRequired: false,
      });
      for (const [id, choices] of choiceOverrides) {
        const selected = values[id];
        if (
          typeof selected === "string" &&
          !choices.some((choice) => choice.value === selected && !choice.disabled)
        ) {
          const option = schema.find((candidate) => candidate.id === id);
          errors.push((option?.label ?? id) + " is unavailable for the current source.");
        }
      }
      for (const messages of invalidEditErrors.values()) errors.push(...messages);
      return [...new Set(errors)];
    },
    destroy() {
      for (const control of mounted.values()) control.clearListeners();
      for (const { button } of actionButtons) button.remove();
      for (const { control } of actionControls) control.destroy?.();
      options.target.replaceChildren();
      mounted.clear();
      sections.clear();
    },
  };
}
