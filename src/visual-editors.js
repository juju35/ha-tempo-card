// ---------------------------------------------------------------------------
// Visual editors (ha-form)
// ---------------------------------------------------------------------------
import { COLORS, DEFAULT_PRICES, INDEX_KEYS, LANGUAGES, SECTIONS } from "./core.js";
import { lang, t } from "./helpers.js";
import { JP_CHEAP, JP_EXPENSIVE, jpAreaName, jpSources, jpZones } from "./japan.js";

// The Japan mode words three options differently (the same jp_ keys as the card's sections).
export const JP_EDITOR_KEYS = { show_period: "jp_show_period", show_season: "jp_season", show_cost: "jp_cost" };

export const DEFAULTS = { source: "tempo", jepx_cheap: JP_CHEAP, jepx_expensive: JP_EXPENSIVE, illustration: true, animations: true, illustration_theme: "auto", show_title: true, show_subtitle: true, show_period: true, show_season: true, show_cost: true, zoom: true, collapsed: [], currency: "EUR" };

export class TempoCardEditor extends HTMLElement {
  static get toggles() {
    return ["illustration", "animations", "show_title", "show_subtitle", "show_period", "show_season", "show_cost"];
  }

  setConfig(config) {
    this._config = { ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  // The Japan sources, worked out exactly as the card does (same `source` option, same discovery): null for France.
  _jp() {
    return jpSources(this._hass, this._config);
  }

  _label(name) {
    const [color, p] = name.split("_");
    if (INDEX_KEYS.includes(name)) return `${t(this._hass, this._config, color)} · ${t(this._hass, this._config, p === "hc" ? "offpeak_short" : "peak_short")}`;
    return t(this._hass, this._config, this._jp() && JP_EDITOR_KEYS[name] ? JP_EDITOR_KEYS[name] : name);
  }

  _helper(name) {
    if (name === "zoom") return t(this._hass, this._config, "zoom_helper");
    // The entity the card found by itself, while the option is empty.
    const jp = this._jp();
    const own = this._config[name];
    if ((name === "spot_entity" || name === "regulated_entity") && jp && !own && jp[name === "spot_entity" ? "spot" : "regulated"]) return t(this._hass, this._config, "jp_detected", { entity: jp[name === "spot_entity" ? "spot" : "regulated"] });
    return undefined;
  }

  // The areas of the discovered zones, "auto" (empty) first; an area set in YAML stays listed.
  _areaOptions() {
    const l = lang(this._hass, this._config);
    const areas = [...new Set([...jpZones(this._hass).map((z) => z.area), String(this._config.area ?? "").trim().toLowerCase()].filter(Boolean))];
    return [{ value: "", label: t(this._hass, this._config, "source_auto") }, ...areas.map((value) => ({ value, label: jpAreaName(value, l) }))];
  }

  _schema() {
    const tr = (k) => this._label(k);
    const sensor = { entity: { domain: ["sensor", "binary_sensor"] } };
    const expandable = (name, icon, schema) => ({ type: "expandable", name, title: tr(name), icon, schema });
    const source = { name: "source", selector: { select: { mode: "dropdown", options: ["tempo", "jepx"].map((value) => ({ value, label: tr(`source_${value}`) })) } } };
    const toggles = { type: "grid", name: "", schema: this.constructor.toggles.map((name) => ({ name, selector: { boolean: {} } })) };
    const theme = { name: "illustration_theme", selector: { select: { mode: "dropdown", options: ["auto", "day", "night"].map((value) => ({ value, label: tr(`theme_${value}`) })) } } };
    // The mini card too: its detail button shows the full card's content with this same configuration.
    const collapsed = { name: "collapsed", selector: { select: { multiple: true, mode: "list", options: SECTIONS.map((value) => ({ value, label: tr(`show_${value}`) })) } } };
    const language = { name: "language", selector: { select: { mode: "dropdown", options: [{ value: "", label: tr("lang_auto") }, ...LANGUAGES.map(([value, label]) => ({ value, label }))] } } };
    // Japan (JEPX, éCO2mix), chosen with `source: jepx`: only its options are listed.
    if (this._jp()) {
      const eco = { entity: { integration: "eco2mix", domain: "sensor" } };
      return [
        { name: "title", selector: { text: {} } },
        source,
        { name: "spot_entity", selector: eco },
        { name: "regulated_entity", selector: eco },
        { name: "area", selector: { select: { mode: "dropdown", options: this._areaOptions() } } },
        { name: "jepx_cheap", selector: { number: { min: 0, step: 0.1, mode: "box", unit_of_measurement: "JPY/kWh" } } },
        { name: "jepx_expensive", selector: { number: { min: 0, step: 0.1, mode: "box", unit_of_measurement: "JPY/kWh" } } },
        toggles,
        theme,
        collapsed,
        language,
      ];
    }
    return [
      { name: "title", selector: { text: {} } },
      source,
      { name: "today_entity", selector: { entity: { domain: "sensor" } } },
      { name: "tomorrow_entity", selector: { entity: { domain: "sensor" } } },
      { name: "offpeak_entity", selector: sensor },
      { name: "offpeak_hours", selector: { text: {} } },
      toggles,
      theme,
      collapsed,
      expandable(
        "indexes",
        "mdi:counter",
        INDEX_KEYS.map((name) => ({ name, selector: { entity: { domain: "sensor" } } })),
      ),
      expandable("prices", "mdi:currency-eur", [
        ...INDEX_KEYS.map((name) => ({ name, selector: { number: { min: 0, step: 0.0001, mode: "box", unit_of_measurement: "/kWh" } } })),
      ]),
      { name: "subscription", selector: { number: { min: 0, step: 0.01, mode: "box" } } },
      { name: "currency", selector: { text: {} } },
      expandable(
        "days_left_entities",
        "mdi:calendar-range",
        COLORS.map((name) => ({ name, selector: { entity: { domain: "sensor" } } })),
      ),
      language,
    ];
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        // The form edits prices as numbers: a price entity set in YAML stays until its number is changed.
        const value = { ...ev.detail.value };
        const kept = Object.entries(this._config.prices || {}).filter(([k, v]) => typeof v === "string" && value.prices?.[k] === DEFAULT_PRICES[k]);
        if (kept.length) value.prices = { ...value.prices, ...Object.fromEntries(kept) };
        this._config = cleanConfig(value);
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    const data = { ...DEFAULTS, ...this._config };
    // The nested forms take an object; the YAML key of the days left is days_left.
    data.indexes = { ...data.indexes };
    data.prices = { ...DEFAULT_PRICES, ...Object.fromEntries(Object.entries(data.prices || {}).filter(([, v]) => typeof v === "number")) };
    data.area ??= "";
    data.days_left_entities = { ...data.days_left };
    delete data.days_left;
    this._form.hass = this._hass;
    if (this._dataFor !== this._config) {
      this._dataFor = this._config;
      this._form.data = data;
    }
    // The schema carries translated labels: it is set again when they change too, e.g. once the language's translations
    // have loaded after a first render in English, with new label functions so that the field names follow.
    const schema = this._schema();
    const key = JSON.stringify([lang(this._hass, this._config), schema, this._label("today_entity"), this._label("zoom"), this._helper("spot_entity"), this._helper("regulated_entity")]);
    if (this._schemaKey !== key) {
      this._schemaKey = key;
      this._form.computeLabel = (s) => this._label(s.name);
      this._form.computeHelper = (s) => this._helper(s.name);
      this._form.schema = schema;
    }
  }
}

// Keeps the YAML minimal: no empty value, no option left at its default, prices only where they differ.
export const cleanConfig = (value) => {
  const config = { ...value };
  if (config.days_left_entities) {
    config.days_left = config.days_left_entities;
    delete config.days_left_entities;
  }
  for (const [k, v] of Object.entries(config)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = { ...v };
      for (const [sk, sv] of Object.entries(o)) if (sv === "" || sv === undefined || sv === null || (k === "prices" && sv === DEFAULT_PRICES[sk])) delete o[sk];
      if (Object.keys(o).length) config[k] = o;
      else delete config[k];
    } else if (v === "" || v === undefined || v === null || (k in DEFAULTS && JSON.stringify(v) === JSON.stringify(DEFAULTS[k]))) delete config[k];
  }
  return config;
};

// The full card's sections too: the detail button shows the full card's content with this same configuration.
export class TempoMiniCardEditor extends TempoCardEditor {
  static get toggles() {
    return ["illustration", "animations", "show_title", "show_subtitle", "zoom", "show_period", "show_season", "show_cost"];
  }
}
