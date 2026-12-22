import assert from "node:assert/strict";
import { test } from "node:test";
import { AFTERNOON, JP_NOW, JP_REGULATED, JP_SPOT, MORNING, NIGHT, entities, jp, jpData, offPeak, pending, redDay, states } from "../scripts/mock-states.mjs";
import { load, makeHass } from "./load.mjs";

const tick = () => new Promise((r) => setTimeout(r, 10));
const TZ = "Europe/Paris";
const html = (card) => card.shadowRoot.innerHTML;

const newCard = async (config = {}, { now = AFTERNOON, overrides = {}, hass = {}, mini = false } = {}) => {
  const tc = load({ now });
  const card = new (mini ? tc.TempoMiniCard : tc.TempoCard)();
  card.setConfig(config);
  card.hass = makeHass(overrides, hass);
  card.connectedCallback();
  await tick();
  return { tc, card };
};

const tc = load();

test("colors are read in every spelling of the integrations", () => {
  for (const v of ["Bleu", "BLEU", "bleu", "blue", "HPJB", "HCJB", "HC BLEU", "Bleu HP", "1", "🔵"]) assert.equal(tc.colorOf(v), "blue", v);
  for (const v of ["Blanc", "BLAN", "white", "HPJW", "HP BLANC", "Blanc HC", "2", "⚪"]) assert.equal(tc.colorOf(v), "white", v);
  for (const v of ["Rouge", "ROUG", "red", "HPJR", "HC ROUGE", "3", "🔴"]) assert.equal(tc.colorOf(v), "red", v);
  for (const v of ["inconnu", "indéterminé", "----", "unavailable", "", null, undefined, true]) assert.equal(tc.colorOf(v), null, String(v));
});

test("periods are read from binary sensors and tariff labels", () => {
  for (const v of ["on", true, "HC", "HCJB", "HC BLEU", "Bleu HC", "Heures creuses", "off-peak"]) assert.equal(tc.periodOf(v), "hc", String(v));
  for (const v of ["off", false, "HP", "HPJR", "HP ROUGE", "Rouge HP", "Heures pleines", "peak"]) assert.equal(tc.periodOf(v), "hp", String(v));
  assert.equal(tc.periodOf("unknown"), null);
});

test("off-peak hours are parsed from a string or a list", () => {
  assert.deepEqual([...tc.parseRanges("22:00-06:00").map((r) => [...r])], [[1320, 360]]);
  assert.deepEqual([...tc.parseRanges(["12:30-14:30", "23h00-07h00"]).map((r) => [...r])], [[750, 870], [1380, 420]]);
  assert.deepEqual([...tc.parseRanges("nonsense").map((r) => [...r])], [[1320, 360]]);
});

test("the current period and its bounds follow the off-peak hours in Paris time", () => {
  const r = tc.parseRanges("22:00-06:00");
  const at = (iso) => tc.periodAt(Date.parse(iso), TZ, r);
  const peak = at(AFTERNOON);
  assert.equal(peak.period, "hp");
  assert.equal(peak.start, Date.parse("2026-11-12T06:00:00+01:00"));
  assert.equal(peak.end, Date.parse("2026-11-12T22:00:00+01:00"));
  const night = at(NIGHT);
  assert.equal(night.period, "hc");
  assert.equal(night.end, Date.parse("2026-11-13T06:00:00+01:00"));
  const early = at("2026-11-13T02:00:00+01:00");
  assert.equal(early.period, "hc");
  assert.equal(early.start, Date.parse("2026-11-12T22:00:00+01:00"));
  // Summer time: the bounds keep their wall-clock time.
  assert.equal(at("2026-07-01T12:00:00+02:00").end, Date.parse("2026-07-01T22:00:00+02:00"));
});

test("a Tempo day runs from 06:00 to 06:00 and a season from 1 September", () => {
  assert.deepEqual({ ...tc.tempoDay(Date.parse("2026-11-13T05:59:00+01:00"), TZ) }, { y: 2026, mo: 11, d: 12 });
  assert.deepEqual({ ...tc.tempoDay(Date.parse("2026-11-13T06:00:00+01:00"), TZ) }, { y: 2026, mo: 11, d: 13 });
  const s = tc.seasonOf({ y: 2027, mo: 3, d: 1 });
  assert.deepEqual({ ...s }, { y: 2026, days: 365 });
  assert.equal(tc.seasonTotal("blue", s), 300);
  assert.equal(tc.seasonTotal("white", s), 43);
  assert.equal(tc.seasonTotal("red", s), 22);
  assert.equal(tc.seasonTotal("blue", tc.seasonOf({ y: 2027, mo: 9, d: 1 })), 301, "leap season");
});

test("RTE Tempo and Linky TIC entities are found through the registry", () => {
  const s = tc.sourcesOf(makeHass(), {});
  assert.equal(s.today.entity, "sensor.rte_tempo_couleur_actuelle");
  assert.equal(s.tomorrow.entity, "sensor.rte_tempo_prochaine_couleur");
  assert.equal(s.period.entity, "binary_sensor.rte_tempo_heures_creuses");
  assert.equal(s.change.entity, "sensor.rte_tempo_heures_creuses_changement");
  assert.equal(s.days_left_red.entity, "sensor.rte_tempo_cycle_jours_restants_rouge");
  assert.equal(s.blue_hc.entity, "sensor.linky_index_tempo_blue_days_off_peak_hours");
  assert.equal(s.red_hp.entity, "sensor.linky_index_tempo_red_days_peak_hours");
  assert.equal(s.price_red_hp.value, 0.7295);
});

test("the meter alone (Linky TIC) gives today, tomorrow and the period", () => {
  const only = Object.fromEntries(Object.entries(entities).filter(([, e]) => e.platform === "linkytic"));
  const s = tc.sourcesOf({ ...makeHass(), entities: only }, {});
  assert.equal(s.today.entity, "sensor.linky_current_pricing_period");
  assert.equal(s.tomorrow.entity, "sensor.linky_next_day_color");
  assert.equal(s.period.entity, "sensor.linky_current_pricing_period");
});

test("Tarif EDF, EDF Tempo and a ZLinky in Zigbee2MQTT are found too", () => {
  const st = {};
  const en = {};
  const add = (platform, entity_id, state, attributes = {}) => {
    st[entity_id] = { entity_id, state, attributes };
    en[entity_id] = { entity_id, platform };
  };
  add("tarif_edf", "sensor.tarif_tempo_couleur_aujourd_hui", "bleu");
  add("tarif_edf", "sensor.tarif_tempo_couleur_demain", "rouge");
  add("tarif_edf", "sensor.tarif_rouge_tempo_heures_pleines_ttc", "0.75");
  add("tarif_edf", "sensor.tarif_bleu_tempo_heures_creuses_ttc", "0.13");
  add("mqtt", "sensor.zlinky_current_tier6_summ_delivered", "515.3", { unit_of_measurement: "kWh" });
  add("mqtt", "sensor.zlinky_tomorrow_color", "ROUG");
  add("mqtt", "sensor.zlinky_active_register_tier_delivered", "HPJB");
  let s = tc.sourcesOf({ states: st, entities: en }, {});
  assert.equal(s.today.entity, "sensor.tarif_tempo_couleur_aujourd_hui");
  assert.equal(s.tomorrow.entity, "sensor.tarif_tempo_couleur_demain");
  assert.equal(s.period.entity, "sensor.zlinky_active_register_tier_delivered");
  assert.equal(s.price_red_hp.entity, "sensor.tarif_rouge_tempo_heures_pleines_ttc");
  assert.equal(s.price_blue_hc.entity, "sensor.tarif_bleu_tempo_heures_creuses_ttc");
  assert.equal(s.red_hp.entity, "sensor.zlinky_current_tier6_summ_delivered");
  // EDF Tempo: one sensor, everything in its attributes.
  add("tempo", "sensor.edf_tempo", "Bleu HP", { today_color: "Bleu", tomorrow_color: "Blanc", current_period: "HP" });
  s = tc.sourcesOf({ states: st, entities: { "sensor.edf_tempo": en["sensor.edf_tempo"] } }, {});
  assert.deepEqual({ ...s.today }, { entity: "sensor.edf_tempo", attr: "today_color" });
  assert.deepEqual({ ...s.period }, { entity: "sensor.edf_tempo", attr: "current_period" });
});

test("Tarif EDF's calendar days are shifted before 06:00, when the Tempo day has not changed yet", async () => {
  const st = {};
  const en = {};
  const add = (platform, entity_id, state, extra = {}) => {
    st[entity_id] = { entity_id, state, attributes: {} };
    en[entity_id] = { entity_id, platform, ...extra };
  };
  add("tarif_edf", "sensor.tarif_tempo_couleur_hier", "blanc");
  add("tarif_edf", "sensor.tarif_tempo_couleur_aujourd_hui", "rouge");
  add("tarif_edf", "sensor.tarif_tempo_couleur_demain", "indéterminé");
  const view = async (now) => {
    const t = load({ now });
    const card = new t.TempoMiniCard();
    card.setConfig({});
    card.hass = { ...makeHass(), states: st, entities: en };
    await tick();
    return html(card);
  };
  const early = await view("2026-11-12T03:00:00+01:00");
  assert.match(early, /aria-label="Today: White day"/, "yesterday's calendar color until 06:00");
  assert.match(early, /aria-label="Tomorrow: Red day"/, "today's calendar color is the next Tempo day");
  const day = await view("2026-11-12T10:00:00+01:00");
  assert.match(day, /aria-label="Today: Red day"/);
  assert.match(day, /aria-label="Tomorrow: Not yet known"/);
});

test("Linky TIC in standard mode gives the colors from its status register", () => {
  const st = {};
  const en = {};
  const add = (key, entity_id, state) => {
    st[entity_id] = { entity_id, state, attributes: {} };
    en[entity_id] = { entity_id, platform: "linkytic", translation_key: key };
  };
  add("status_tempo_color_today", "sensor.linky_couleur_du_jour", "white");
  add("status_tempo_color_tomorrow", "sensor.linky_couleur_du_lendemain", "red");
  add("active_energy_provider_6", "sensor.linky_easf06", "515.3");
  const s = tc.sourcesOf({ states: st, entities: en }, {});
  assert.equal(s.today.entity, "sensor.linky_couleur_du_jour");
  assert.equal(s.tomorrow.entity, "sensor.linky_couleur_du_lendemain");
  assert.equal(s.red_hp.entity, "sensor.linky_easf06");
});

test("an unreadable price entity falls back to the default grid", async () => {
  const { card } = await newCard({ prices: { white_hp: "sensor.my_price" } }, { overrides: { "sensor.my_price": { state: "unavailable" } } });
  assert.match(html(card), /€0\.1921\/kWh/);
});

test("the options take precedence over the discovered entities, prices included", () => {
  const s = tc.sourcesOf(makeHass(), {
    today_entity: "sensor.linky_current_pricing_period",
    indexes: { blue_hc: "sensor.my_index" },
    prices: { red_hp: 0.8, blue_hp: "sensor.my_price" },
    days_left: { blue: "sensor.my_blue" },
  });
  assert.equal(s.today.entity, "sensor.linky_current_pricing_period");
  assert.equal(s.blue_hc.entity, "sensor.my_index");
  assert.equal(s.price_red_hp.value, 0.8);
  assert.equal(s.price_blue_hp.entity, "sensor.my_price");
  assert.equal(s.days_left_blue.entity, "sensor.my_blue");
});

test("the full card shows the days, the period with its countdown, the season and the cost", async () => {
  const { card } = await newCard();
  const h = html(card);
  assert.match(h, /aria-label="Today: White day"/);
  assert.match(h, /aria-label="Tomorrow: Red day"/);
  assert.match(h, /class="day c-white live clickable"/, "today animated");
  assert.match(h, /ends in 6 hr 18 min/);
  assert.match(h, /6:00 AM – 10:00 PM/);
  assert.match(h, /€0\.1921\/kWh/);
  assert.match(h, /Then Off-peak hours/);
  assert.match(h, /€0\.1536\/kWh/, "off-peak price of the same white day");
  assert.match(h, /Season 2026–2027/);
  assert.match(h, /19 of 22 left/);
  assert.match(h, /<div class="v">€1\.66<\/div><div class="s">9\.7 kWh<\/div>/);
  assert.match(h, /<div class="v">€37\.22<\/div>/);
  assert.match(h, /class="scene c-white p-hp"/);
});

test("the statistics are asked once per day buckets of the month, in kWh changes", async () => {
  const { card } = await newCard();
  const calls = card.hass.calls;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].type, "recorder/statistics_during_period");
  assert.equal(calls[0].period, "day");
  assert.deepEqual([...calls[0].types], ["change"]);
  assert.equal(calls[0].start_time, "2026-10-31T23:00:00.000Z");
  assert.equal(calls[0].statistic_ids.length, 6);
  assert.deepEqual({ ...calls[0].units }, { energy: "kWh" }, "Wh / MWh indexes converted by Home Assistant");
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  await tick();
  assert.equal(calls.length, 1, "not asked again within five minutes");
});

test("statistics that cannot be read show no cost rather than a zero one", async () => {
  const failing = { callWS: async () => Promise.reject(new Error("no recorder")) };
  const { card } = await newCard({ subscription: 15.8 }, { hass: failing });
  const h = html(card);
  assert.match(h, /<div class="v">—<\/div>/);
  assert.doesNotMatch(h, /€15\.80|€0\.53|incl\. subscription/);
  assert.doesNotMatch(h, /class="rows cost"/);
});

test("a failed refresh keeps the figures already read", async () => {
  const { card } = await newCard();
  card._stats = { ...card._stats, at: 0 };
  card.hass = { ...card.hass, callWS: async () => Promise.reject(new Error("timeout")), states: { ...card.hass.states } };
  await tick();
  assert.match(html(card), /<div class="v">€37\.22<\/div>/);
});

test("the monthly subscription is added to the cost", async () => {
  const { card } = await newCard({ subscription: 15.8 });
  // 37.22 + 15.80; the day gets 15.80 / 30.
  assert.match(html(card), /€53\.02/);
  assert.match(html(card), /€2\.18/);
  assert.match(html(card), /incl\. subscription/);
});

test("off-peak at night: tomorrow's color sets the price of the next peak hours", async () => {
  const { card } = await newCard({}, { now: NIGHT, overrides: offPeak });
  const h = html(card);
  assert.match(h, /class="scene c-blue p-hc"/);
  assert.match(h, /Then Peak hours/);
  assert.match(h, /€0\.1921\/kWh/, "white peak price after 06:00");
  assert.match(h, /ends in 6 hr 50 min/);
});

test("a red day at peak hours flashes the warning and pulses today's disc", async () => {
  const { card } = await newCard({}, { overrides: redDay });
  assert.match(html(card), /class="scene c-red p-hp"/);
  assert.match(html(card), /class="day c-red live clickable"/);
  assert.match(html(card), /€0\.7295\/kWh/);
});

test("tomorrow not yet known waits with a turning dashed disc", async () => {
  const { card } = await newCard({}, { now: MORNING, overrides: pending });
  assert.match(html(card), /aria-label="Tomorrow: Not yet known"/);
  assert.match(html(card), /<div class="disc pending">/);
});

test("when the entity disagrees with the off-peak hours, the integration's change time sets the countdown", async () => {
  const { card } = await newCard({}, { overrides: { "binary_sensor.rte_tempo_heures_creuses": { state: "on" } } });
  assert.match(html(card), /Off-peak hours/);
  assert.match(html(card), /ends in 6 hr 18 min/, "RTE Tempo's next change at 22:00");
  const other = await newCard({}, { overrides: { "binary_sensor.rte_tempo_heures_creuses": { state: "on" }, "sensor.rte_tempo_heures_creuses_changement": { state: "unknown" } } });
  assert.doesNotMatch(html(other.card), /ends in/);
});

test("sections can be hidden or folded, and fold back on a click elsewhere", async () => {
  const { tc: t, card } = await newCard({ show_cost: false, collapsed: ["season"] });
  assert.doesNotMatch(html(card), /Estimated cost/);
  assert.match(html(card), /data-section="season" aria-expanded="false"/);
  assert.doesNotMatch(html(card), /19 of 22 left/);
  const title = { dataset: { action: "toggle_section", section: "season" } };
  card.events = [];
  card.shadowRoot.listeners.click({ composedPath: () => [title, card], stopPropagation() {} });
  assert.match(html(card), /19 of 22 left/);
  // The masonry view is told the card's size changed.
  assert.ok(card.events.some((e) => e.type === "iron-resize"));
  card.events = [];
  t.fire("pointerdown", { composedPath: () => [] });
  t.fire("pointerup", { composedPath: () => [] });
  assert.doesNotMatch(html(card), /19 of 22 left/);
  assert.ok(card.events.some((e) => e.type === "iron-resize"));
});

test("the masonry size follows the drawn height, 7 before the card is drawn", async () => {
  const { card } = await newCard();
  assert.equal(card.getCardSize(), 7);
  const drawn = (offsetHeight) => {
    card.shadowRoot.querySelector = (sel) => (sel === "ha-card" ? { offsetHeight } : null);
    return card.getCardSize();
  };
  assert.equal(drawn(420), 9);
  assert.equal(drawn(80), 2);
});

test("no Tempo entity: a message says what to set", async () => {
  const t = load();
  const card = new t.TempoCard();
  card.setConfig({});
  card.hass = { ...makeHass(), entities: {} };
  assert.match(html(card), /No Tempo entity found/);
});

test("the mini card shows the two days and switches to the full card and back", async () => {
  const { tc: t, card } = await newCard({}, { mini: true });
  assert.match(html(card), /class="pill c-white live clickable"/);
  assert.match(html(card), /Peak hours · ends in 6 hr 18 min/);
  assert.match(html(card), /data-action="zoom"/);
  assert.deepEqual({ ...card.getGridOptions() }, { columns: 6, min_columns: 3, rows: "auto" });
  card.shadowRoot.listeners.click({ composedPath: () => [{ dataset: { action: "zoom" } }, card], stopPropagation() {}, detail: 1 });
  assert.match(html(card), /Season 2026–2027/);
  t.fire("pointerdown", { composedPath: () => [] });
  t.fire("pointerup", { composedPath: () => [] });
  assert.doesNotMatch(html(card), /Season 2026–2027/);
  const noZoom = await newCard({ zoom: false }, { mini: true });
  assert.doesNotMatch(html(noZoom.card), /data-action="zoom"/);
});

test("a click on a day opens its entity", async () => {
  const { card } = await newCard();
  card.shadowRoot.listeners.click({ composedPath: () => [{ dataset: { entity: "sensor.rte_tempo_prochaine_couleur" } }, card], stopPropagation() {} });
  const ev = card.events.at(-1);
  assert.equal(ev.type, "hass-more-info");
  assert.equal(ev.detail.entityId, "sensor.rte_tempo_prochaine_couleur");
});

test("the cards are translated", async () => {
  const { card } = await newCard({ language: "fr" });
  assert.match(html(card), /Jour blanc/);
  assert.match(html(card), /Heures pleines/);
  assert.match(html(card), /Saison 2026–2027/);
});

test("every language has every text, and the editor lists them all", () => {
  const keys = Object.keys(tc.STRINGS.en).sort();
  for (const [l, table] of Object.entries(tc.STRINGS)) assert.deepEqual(JSON.parse(JSON.stringify(Object.keys(table).sort())), keys, l);
  assert.deepEqual(JSON.parse(JSON.stringify(tc.LANGUAGES.map(([l]) => l).sort())), Object.keys(tc.STRINGS).sort());
  assert.equal(Object.keys(tc.STRINGS).length, 23);
});

test("the editor keeps the YAML minimal", () => {
  const out = tc.cleanConfig({
    title: "",
    show_period: true,
    show_cost: false,
    collapsed: [],
    prices: { ...tc.DEFAULT_PRICES, red_hp: 0.8 },
    indexes: { blue_hc: "" },
    days_left_entities: { red: "sensor.x" },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(out)), { show_cost: false, prices: { red_hp: 0.8 }, days_left: { red: "sensor.x" } });
});

test("the visual editor builds its form", () => {
  const t = load();
  const ed = new t.TempoCardEditor();
  ed.hass = makeHass();
  ed.setConfig({ prices: { red_hp: 0.8 } });
  const form = ed._form;
  assert.ok(form.schema.some((f) => f.name === "today_entity"));
  assert.equal(form.data.prices.red_hp, 0.8);
  assert.equal(form.data.prices.blue_hc, t.DEFAULT_PRICES.blue_hc);
  assert.equal(form.computeLabel({ name: "red_hp" }), "Red · Peak");
  assert.equal(t.TempoCard.getConfigElement().constructor, t.TempoCardEditor);
});

test("the editors offer the currency; the mini card's, the full card's options its detail view uses", () => {
  const t = load();
  const names = (Cls) => {
    const ed = new Cls();
    ed.hass = makeHass();
    ed.setConfig({});
    return ed._form.schema.flatMap((f) => (f.type === "grid" ? f.schema.map((x) => x.name) : [f.name]));
  };
  const full = names(t.TempoCardEditor);
  const mini = names(t.TempoMiniCardEditor);
  assert.ok(full.includes("currency") && mini.includes("currency"));
  for (const name of full) assert.ok(mini.includes(name), name);
  assert.ok(mini.includes("zoom"));
  for (const [l, table] of Object.entries(t.STRINGS)) assert.ok(table.currency, l);
  // EUR, the default, stays out of the YAML.
  assert.deepEqual(JSON.parse(JSON.stringify(t.cleanConfig({ currency: "EUR", show_season: false }))), { show_season: false });
  assert.deepEqual(JSON.parse(JSON.stringify(t.cleanConfig({ currency: "CHF" }))), { currency: "CHF" });
});

test("the visual editor keeps a price entity set in YAML", () => {
  const t = load();
  const ed = new t.TempoCardEditor();
  ed.hass = makeHass();
  ed.setConfig({ prices: { red_hp: "sensor.my_price" } });
  const changed = (value) => {
    ed._form.listeners["value-changed"]({ detail: { value }, stopPropagation() {} });
    return JSON.parse(JSON.stringify(ed.events.at(-1).detail.config));
  };
  assert.deepEqual(changed({ ...ed._form.data, title: "Tempo" }), { title: "Tempo", prices: { red_hp: "sensor.my_price" } });
  assert.deepEqual(changed({ ...ed._form.data, prices: { ...t.DEFAULT_PRICES, red_hp: 0.8 } }), { prices: { red_hp: 0.8 } });
});

test("mock states carry no personal name", () => {
  assert.ok(Object.keys(states).every((id) => /^(sensor|binary_sensor)\.(rte_tempo|linky)_/.test(id)));
});

test("folding: a tap elsewhere (pointer) folds, not a press in the card; a keyboard click too; leaving the page folds back", async () => {
  const { tc: t, card } = await newCard({ collapsed: ["season"] });
  const title = { dataset: { action: "toggle_section", section: "season" } };
  const open = () => card.shadowRoot.listeners.click({ composedPath: () => [title, card], stopPropagation() {} });
  open();
  // A slider pressed in the card and released outside of it: nothing folds.
  t.fire("pointerdown", { composedPath: () => [card] });
  t.fire("pointerup", { composedPath: () => [] });
  assert.match(html(card), /19 of 22 left/);
  // A mouse click with no pointer events around it does not fold either (the pointer does it); a keyboard one does.
  t.fire("click", { detail: 1, composedPath: () => [] });
  assert.match(html(card), /19 of 22 left/);
  t.fire("click", { detail: 0, composedPath: () => [] });
  assert.doesNotMatch(html(card), /19 of 22 left/);
  // Left with the section open and back: folded.
  open();
  card.disconnectedCallback();
  card.connectedCallback();
  assert.doesNotMatch(html(card), /19 of 22 left/);
});

test("no rewrite under a press: drawn after its release, and at once by its click", async () => {
  const { card } = await newCard({ collapsed: ["season"] });
  const before = html(card);
  card._pressing = true;
  card._toggled = new Map([["season", false]]);
  card._update();
  assert.equal(html(card), before, "no rewrite under the pointer");
  card._onPressEnd();
  await tick();
  assert.match(html(card), /19 of 22 left/, "drawn right after the release");
  card._pressing = true;
  card._pressClick({ detail: 1 });
  const title = { dataset: { action: "toggle_section", section: "season" } };
  card.shadowRoot.listeners.click({ composedPath: () => [title, card], stopPropagation() {} });
  assert.doesNotMatch(html(card), /19 of 22 left/, "the click draws at once");
  card.disconnectedCallback();
  assert.equal(card._pressing, false);
});

test("the illustrated header: the scene in the banner, night with a dark theme, unique ids per card", async () => {
  const { tc: mod, card } = await newCard();
  const h = html(card);
  assert.match(h, /<div class="banner">/);
  assert.match(h, /class="tc-ground"/);
  assert.match(h, /class="type-icon c-white p-hp"/, "icon in the day's color, peak");
  assert.doesNotMatch(h, /class="picture"/, "the hero picture moves to the banner");
  const other = new mod.TempoCard();
  other.setConfig({});
  other.hass = makeHass();
  const ids = (x) => [...html(x).matchAll(/id="(tc-[\w-]+)"/g)].map((m) => m[1]);
  assert.equal(ids(card).length, 0, "no id in the banner's picture");
  for (const x of [card, other]) x.setConfig({ illustration: false });
  assert.ok(ids(card).length > 0, "the classic picture has its gradients");
  assert.equal(ids(card).filter((id) => ids(other).includes(id)).length, 0, "no id shared between two cards");
  const down = { "sun.sun": { state: "below_horizon", attributes: {} } };
  const { card: light } = await newCard({}, { overrides: down });
  assert.match(html(light), /<div class="banner">/, "light theme after sunset: day");
  const { card: night } = await newCard({}, { overrides: down, hass: { themes: { darkMode: true } } });
  assert.match(html(night), /<div class="banner night">/);
  const { card: day } = await newCard({ illustration_theme: "day" }, { overrides: down, hass: { themes: { darkMode: true } } });
  assert.match(html(day), /<div class="banner">/);
  const { card: forced } = await newCard({ illustration_theme: "night" });
  assert.match(html(forced), /banner night/);
});

test("illustrated header: the dark theme shows the night picture even while the sun is up; forced day/night win", async () => {
  const up = { "sun.sun": { state: "above_horizon", attributes: {} } };
  for (const mini of [false, true]) {
    const banner = async (darkMode, config = {}) => html((await newCard(config, { overrides: up, hass: { themes: { darkMode } }, mini })).card).match(/<div class="banner[^"]*">/)[0];
    assert.match(await banner(true), / night/);
    assert.doesNotMatch(await banner(false), / night/);
    assert.doesNotMatch(await banner(true, { illustration_theme: "day" }), / night/);
    assert.match(await banner(false, { illustration_theme: "night" }), / night/);
  }
});

test("off-peak lightens the icon; illustration: false keeps the classic header", async () => {
  const { card } = await newCard({}, { now: NIGHT, overrides: offPeak });
  assert.match(html(card), /class="type-icon c-blue p-hc"/);
  const { card: classic } = await newCard({ illustration: false });
  assert.doesNotMatch(html(classic), /class="banner/);
  assert.match(html(classic), /<div class="header">/);
  assert.match(html(classic), /class="picture"/);
  const { card: mini } = await newCard({}, { mini: true });
  assert.match(html(mini), /class="banner zoomable"/);
});

test("visual editor: schema and labels set again once the language's translations are in", () => {
  const t = load();
  // Until its file has loaded, a language reads the English texts (scripts/i18n-split.mjs).
  const fr = { ...t.STRINGS.fr };
  for (const k of Object.keys(fr)) t.STRINGS.fr[k] = t.STRINGS.en[k];
  const ed = new t.TempoCardEditor();
  const config = { type: "custom:tempo-card", language: "fr" };
  ed.hass = makeHass();
  ed.setConfig(config);
  const form = ed._form;
  const [schema, label] = [form.schema, form.computeLabel];
  assert.equal(label({ name: "today_entity" }), t.STRINGS.en.today_entity);
  Object.assign(t.STRINGS.fr, fr);
  // The redraw the translations loader asks for once the file is in.
  ed.setConfig(config);
  assert.notEqual(form.schema, schema);
  assert.notEqual(form.computeLabel, label);
  assert.ok(JSON.stringify(form.schema).includes(JSON.stringify(fr.lang_auto)));
  assert.equal(form.computeLabel({ name: "today_entity" }), fr.today_entity);
});

test("charter: no filled button, tiles with a 10 px radius", async () => {
  const { card } = await newCard();
  const css = html(card).match(/<style>([\s\S]*?)<\/style>/g).join("\n");
  const rule = (sel) => css.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.()]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  // The only button is the zoom one, posed on the header: no fill at rest.
  assert.doesNotMatch(rule(".zoom"), /background:/);
  for (const [, sel, body] of css.matchAll(/([^{}]*(?:button|\.btn)[^{}]*)\{([^}]*)\}/g)) {
    if (/:hover|:focus/.test(sel)) continue;
    assert.doesNotMatch(body, /background: (?!transparent|none)/, sel.trim());
  }
  assert.match(rule(".day"), /border-radius: 10px/);
  assert.match(rule(".tile"), /border-radius: 10px/);
});

// ---------------------------------------------------------------------------
// Japan (JEPX, the éCO2mix integration)
// ---------------------------------------------------------------------------
const plain = (v) => JSON.parse(JSON.stringify(v));
// A hass with the Japan mocks; `patch` merges into states ({ id: { state, attributes } }), `drop` removes entities.
const jpHass = ({ patch = {}, drop = [], tomorrow = true, extraEntities = {}, extraStates = {} } = {}) => {
  const d = tomorrow ? jp : jpData({ tomorrow: false });
  const st = { ...d.states, ...extraStates };
  for (const [id, o] of Object.entries(patch)) st[id] = { ...st[id], ...o, attributes: { ...st[id].attributes, ...o.attributes } };
  const ents = { ...d.entities, ...extraEntities };
  for (const id of drop) {
    delete st[id];
    delete ents[id];
  }
  return { states: st, entities: ents, config: d.hassConfig };
};
const jpCard = (config = {}, { now = JP_NOW, mini = false, ...opts } = {}) => newCard({ source: "jepx", ...config }, { now, mini, hass: jpHass(opts) });
// [color class, aria label] of the today / tomorrow tile.
const dayTile = (card, key) => {
  const m = html(card).match(new RegExp(`<div class="day c-(\\w+)[^"]*"[^>]*aria-label="(${key === "today" ? "Today" : "Tomorrow"}: [^"]*)"`));
  return m ? [m[1], m[2]] : null;
};

test("Japan: the zones of the éCO2mix integration are found by platform and translation key, grouped by device", () => {
  assert.deepEqual(plain(tc.jpSources(jpHass(), { source: "jepx" })), { area: "tokyo", spot: JP_SPOT, regulated: JP_REGULATED });
  // Another zone: the first by name, or the one asked for by `area`; other sensors of the integration are not zones.
  const k = (id) => `sensor.kansai_${id}`;
  const two = jpHass({
    extraEntities: {
      [k("spot")]: { entity_id: k("spot"), platform: "eco2mix", device_id: "kansai", translation_key: "jp_spot_price" },
      [k("reg")]: { entity_id: k("reg"), platform: "eco2mix", device_id: "kansai", translation_key: "jp_regulated_price" },
      "sensor.tokyo_other": { entity_id: "sensor.tokyo_other", platform: "eco2mix", device_id: "tokyo", translation_key: "jp_utilization" },
    },
    extraStates: {
      [k("spot")]: { entity_id: k("spot"), state: "12", attributes: { area: "kansai" } },
      [k("reg")]: { entity_id: k("reg"), state: "20.89", attributes: { area: "kansai" } },
      "sensor.tokyo_other": { entity_id: "sensor.tokyo_other", state: "5", attributes: {} },
    },
  });
  assert.deepEqual(plain(tc.jpSources(two, { source: "jepx" })), { area: "kansai", spot: k("spot"), regulated: k("reg") });
  assert.equal(tc.jpSources(two, { source: "jepx", area: "Tokyo" }).spot, JP_SPOT);
  assert.equal(tc.jpSources(two, { source: "jepx", area: "tokyo" }).regulated, JP_REGULATED);
  assert.deepEqual(plain(tc.jpSources(two, { source: "jepx", area: "hokkaido" })), { area: "hokkaido", spot: null, regulated: null });
  // The options come first.
  assert.equal(tc.jpSources(two, { source: "jepx", spot_entity: JP_SPOT, regulated_entity: "sensor.mine" }).regulated, "sensor.mine");
});

test("Japan: only `source: jepx` shows it, never the sensors found", () => {
  assert.equal(tc.jpSources(makeHass(), {}), null);
  for (const config of [{}, { source: "tempo" }, { source: "auto" }, { area: "tokyo" }, { spot_entity: JP_SPOT }]) assert.equal(tc.jpSources(jpHass(), config), null);
  assert.equal(tc.jpSources(jpHass(), { source: "jepx" }).spot, JP_SPOT);
  assert.deepEqual(plain(tc.jpSources(makeHass(), { source: "jepx", area: "kansai" })), { area: "kansai", spot: null, regulated: null });
});

test("Japan: a forced source without sensor says so, the French card still says its own", async () => {
  const { card } = await newCard({ source: "jepx" });
  assert.match(html(card), /No JEPX price sensor found/);
  const fr = await newCard({}, { hass: { entities: {}, states: {} } });
  assert.match(html(fr.card), /No Tempo entity found/);
});

test("Japan: the day level follows the daily average, 19.9 blue, 20 white, 35 red", async () => {
  const level = async (average, config = {}) => {
    const { card } = await jpCard(config, { patch: { [JP_SPOT]: { attributes: { today_average: average } } } });
    return dayTile(card, "today");
  };
  assert.deepEqual(await level(19.9), ["blue", "Today: Cheap day"]);
  assert.deepEqual(await level(20), ["white", "Today: Normal day"]);
  assert.deepEqual(await level(34.99), ["white", "Today: Normal day"]);
  assert.deepEqual(await level(35), ["red", "Today: Expensive day"]);
  assert.deepEqual(await level(0), ["blue", "Today: Cheap day"]);
  // The thresholds are options.
  assert.deepEqual(await level(22, { jepx_cheap: 25 }), ["blue", "Today: Cheap day"]);
  assert.deepEqual(await level(22, { jepx_expensive: 22 }), ["red", "Today: Expensive day"]);
  assert.equal(tc.jpLevel(19.9), "blue");
  assert.equal(tc.jpLevel(20), "white");
  assert.equal(tc.jpLevel(35), "red");
  assert.equal(tc.jpLevel(null), null);
});

test("Japan: tomorrow is unknown until JEPX publishes it, then its average gives its level", async () => {
  const wait = await jpCard({}, { tomorrow: false });
  assert.deepEqual(dayTile(wait.card, "tomorrow"), ["unknown", "Tomorrow: Not published yet (around 10:00)"]);
  assert.doesNotMatch(html(wait.card), /class="jp-head"><span>Tomorrow/);
  const out = await jpCard({});
  assert.deepEqual(dayTile(out.card, "tomorrow"), ["blue", "Tomorrow: Cheap day"]);
  assert.match(html(out.card), /Avg\. ¥16\.75\/kWh/);
  assert.match(html(out.card), /Avg\. ¥20\.89\/kWh/);
  // The mean of the slots when the sensor gives no average.
  const mean = await jpCard({}, { patch: { [JP_SPOT]: { attributes: { tomorrow_average: null } } } });
  assert.equal(dayTile(mean.card, "tomorrow")[0], "blue");
});

test("Japan: the title, the subtitle and the level names are the Japan ones, in the card's language", async () => {
  const { card } = await jpCard();
  const h = html(card);
  assert.match(h, /Electricity price \(JEPX\)/);
  assert.match(h, /Current price · <\/span>¥35\.40\/kWh/);
  assert.doesNotMatch(h, /EDF Tempo|Peak hours|Blue day|Red day|Season/);
  const fr = await jpCard({ language: "fr" });
  assert.match(html(fr.card), /Prix de l&#39;électricité \(JEPX\)/);
  assert.match(html(fr.card), /Aujourd&#39;hui: Jour normal/);
  const ja = await jpCard({ language: "ja" });
  assert.match(html(ja.card), /電気料金（JEPX）/);
  assert.match(html(ja.card), /今日: 普通の日/);
  assert.match(html(ja.card), /今日の48コマ/);
  assert.match(html((await jpCard({ title: "Maison" })).card), /Maison/);
});

test("Japan: peak means the slot costs more than today's average", async () => {
  const peak = await jpCard();
  assert.match(html(peak.card), /type-icon c-white p-hp/);
  assert.match(html(peak.card), /Above average/);
  const low = await jpCard({}, { now: "2026-12-22T03:10:00+09:00" });
  assert.match(html(low.card), /type-icon c-white p-hc/);
  assert.match(html(low.card), /Below average/);
});

test("Japan: the current slot, its countdown, the next slot and the cheapest slot left", async () => {
  const { card } = await jpCard();
  const h = html(card);
  assert.match(h, /5:30\sPM – 6:00\sPM/);
  assert.match(h, /ends in 18 min/);
  assert.match(h, /width:40%/);
  assert.match(h, /Current 30-minute slot/);
  assert.match(h, /Current price<\/span><\/div><div class="v">¥35\.40\/kWh/);
  assert.match(h, /Next slot<\/span><\/div><div class="v">¥39\.00\/kWh/);
  // Tomorrow published and cheaper: its cheapest slot (0.8 x 11.5 = 9.20, from 3:00 AM) is the one shown.
  assert.match(h, /Cheapest slot tomorrow<\/span><\/div><div class="v">¥9\.20\/kWh/);
  assert.match(h, /3:00\sAM – 3:30\sAM/);
  // Not published yet: the cheapest slot left today (23:00, 16.00).
  const wait = await jpCard({}, { tomorrow: false });
  assert.match(html(wait.card), /Cheapest slot left today<\/span><\/div><div class="v">¥16\.00\/kWh/);
  assert.match(html(wait.card), /11:00\sPM – 11:30\sPM/);
  // At 23:30 the next slot is tomorrow's first one.
  const late = await jpCard({}, { now: "2026-12-22T23:40:00+09:00" });
  assert.match(html(late.card), /Next slot<\/span><\/div><div class="v">¥10\.40\/kWh/);
});

test("Japan: the 48 slots, tomorrow's below once published, the current one outlined", async () => {
  const one = await jpCard({}, { tomorrow: false });
  assert.equal(html(one.card).match(/class="jb /g).length, 48);
  const two = await jpCard();
  const h = html(two.card);
  assert.equal(h.match(/class="jb /g).length, 96);
  assert.equal(h.match(/class="jb [^"]*\bnow\b/g).length, 1);
  assert.match(h, /class="jb c-red now" style="height:[\d.]+%" title="5:30\sPM · ¥35\.40\/kWh"/);
  assert.match(h, /class="jb c-blue past"/);
  assert.match(h, /<span>Today<\/span>/);
  assert.match(h, /data-section="season"/);
  // The section keeps its key: `collapsed` still folds it.
  const folded = await jpCard({ collapsed: ["season"] });
  assert.doesNotMatch(html(folded.card), /class="jb /);
  assert.match(html(folded.card), /data-section="season" aria-expanded="false"/);
});

test("Japan: the tariff grid is the sensor's, else the built-in one of the area", async () => {
  const sensor = await jpCard();
  const h = html(sensor.card);
  assert.match(h, /Regulated tariff/);
  assert.match(h, /東京電力エナジーパートナー/);
  assert.match(h, /従量電灯B/);
  assert.match(h, /Up to 120 kWh<\/span><span class="v">¥29\.85\/kWh/);
  assert.match(h, /121 – 300 kWh<\/span><span class="v">¥36\.45\/kWh/);
  assert.match(h, /Above 300 kWh<\/span><span class="v">¥40\.54\/kWh/);
  assert.match(h, /In force since November 1, 2026/);
  assert.match(h, /Excludes the fuel cost adjustment and the renewable energy surcharge/);
  assert.match(h, new RegExp(`data-entity="${JP_REGULATED}"`));
  // The sensor takes precedence over the grid.
  const own = await jpCard({}, { patch: { [JP_REGULATED]: { attributes: { tiers: [{ up_to_kwh: 100, price: 99 }, { up_to_kwh: null, price: 120 }] } } } });
  assert.match(html(own.card), /Up to 100 kWh<\/span><span class="v">¥99\.00\/kWh/);
  assert.doesNotMatch(html(own.card), /29\.85/);
  // No regulated sensor: the grid of the area is still shown, with no click target.
  const built = await jpCard({}, { drop: [JP_REGULATED] });
  assert.match(html(built.card), /東京電力エナジーパートナー/);
  assert.match(html(built.card), /Up to 120 kWh<\/span><span class="v">¥29\.85\/kWh/);
  assert.doesNotMatch(html(built.card), new RegExp(`data-entity="${JP_REGULATED}"`));
  // Another area, with a minimum charge; one with no date.
  const kansai = await jpCard({}, { patch: { [JP_SPOT]: { attributes: { area: "kansai" } } }, drop: [JP_REGULATED] });
  assert.match(html(kansai.card), /関西電力/);
  assert.match(html(kansai.card), /Minimum charge ¥763\.81 \(first 15 kWh\)/);
  assert.match(html(kansai.card), /Up to 120 kWh<\/span><span class="v">¥20\.89\/kWh/);
  const okinawa = await jpCard({}, { patch: { [JP_SPOT]: { attributes: { area: "okinawa" } } }, drop: [JP_REGULATED] });
  assert.match(html(okinawa.card), /沖縄電力/);
  assert.doesNotMatch(html(okinawa.card), /In force since/);
  // Ten areas in the built-in grid, three tiers each.
  assert.equal(Object.keys(tc.JP_REGULATED_TARIFFS).length, 10);
  for (const a of Object.values(tc.JP_REGULATED_TARIFFS)) assert.equal(a.tiers.length, 3);
});

test("Japan: sections can be hidden, no consumption cost, values open the more-info dialog", async () => {
  const { card } = await jpCard({ show_period: false, show_cost: false });
  assert.doesNotMatch(html(card), /Current 30-minute slot|Regulated tariff/);
  assert.match(html(card), /Today&#39;s 48 slots/);
  const full = await jpCard();
  assert.doesNotMatch(html(full.card), /This month|Estimated cost/);
  assert.equal(full.card._hass.calls.length, 0, "no statistics read");
  full.card.shadowRoot.listeners.click({ composedPath: () => [{ dataset: { entity: JP_SPOT } }, full.card], stopPropagation() {} });
  const ev = full.card.events.at(-1);
  assert.equal(ev.type, "hass-more-info");
  assert.equal(ev.detail.entityId, JP_SPOT);
  for (const id of [JP_SPOT, JP_REGULATED]) assert.match(html(full.card), new RegExp(`data-entity="${id}"`));
});

test("Japan: the mini card shows the same levels, compactly", async () => {
  const { card } = await jpCard({}, { mini: true });
  const h = html(card);
  assert.match(h, /Electricity price \(JEPX\)/);
  assert.match(h, /<span class="v">Normal<\/span>/);
  assert.match(h, /<span class="v">Cheap<\/span>/);
  assert.match(h, /Above average · ends in 18 min/);
  assert.doesNotMatch(h, /jp-bars|Regulated tariff/);
  // Detailed: the full card's content.
  card._setZoom(true);
  assert.match(html(card), /Today&#39;s 48 slots/);
});

test("Japan: the card redraws when the price changes, and a sensor not yet refreshed after midnight reads the new day", async () => {
  const { card } = await jpCard();
  assert.match(html(card), /¥35\.40\/kWh/);
  card.hass = makeHass({}, jpHass({ patch: { [JP_SPOT]: { state: "36.5" } } }));
  assert.match(html(card), /Current price · <\/span>¥36\.50\/kWh/);
  // Just after midnight the sensor has not refreshed: its "tomorrow" is today.
  const night = await jpCard({}, { now: "2026-12-23T00:10:00+09:00" });
  assert.deepEqual(dayTile(night.card, "today"), ["blue", "Today: Cheap day"]);
  assert.match(html(night.card), /12:00\sAM – 12:30\sAM/);
  assert.deepEqual(dayTile(night.card, "tomorrow"), ["unknown", "Tomorrow: Not published yet (around 10:00)"]);
});

test("Japan: French behaviour is unchanged, with or without the Japan sensors", async () => {
  const base = html((await newCard()).card);
  assert.doesNotMatch(base, /jp-|JEPX|Cheap|Above average/);
  assert.match(base, /EDF Tempo/);
  // The French sensors of the éCO2mix integration are not Japan sensors.
  const co2 = { entity_id: "sensor.eco2mix_co2", platform: "eco2mix", translation_key: "co2_rate" };
  const french = await newCard({}, { hass: { entities: { ...entities, [co2.entity_id]: co2 }, states: { ...states, [co2.entity_id]: { entity_id: co2.entity_id, state: "40", attributes: {} } } } });
  assert.equal(html(french.card), base);
  // With the Japan sensors there: the same card, from its own sensors.
  const both = { entities: { ...entities, ...jp.entities }, states: { ...states, ...jp.states } };
  for (const config of [{}, { source: "tempo" }]) assert.equal(html((await newCard(config, { hass: both })).card), base);
  const mini = html((await newCard({}, { mini: true })).card);
  assert.equal(html((await newCard({}, { mini: true, hass: both })).card), mini);
});

test("Japan: the editor lists the new options and keeps the YAML minimal", () => {
  assert.deepEqual(plain(tc.cleanConfig({ source: "tempo", jepx_cheap: 20, jepx_expensive: 35, area: "" })), {});
  assert.deepEqual(plain(tc.cleanConfig({ source: "jepx", jepx_cheap: 18, jepx_expensive: 35, area: "kansai" })), { source: "jepx", jepx_cheap: 18, area: "kansai" });
  for (const Editor of [tc.TempoCardEditor, tc.TempoMiniCardEditor]) {
    const ed = new Editor();
    ed.hass = jpHass();
    ed.setConfig({ source: "jepx" });
    const names = ed._form.schema.map((f) => f.name);
    for (const n of ["source", "spot_entity", "regulated_entity", "area", "jepx_cheap", "jepx_expensive"]) assert.ok(names.includes(n), n);
    assert.equal(ed._form.data.jepx_cheap, 20);
    assert.equal(ed._form.data.jepx_expensive, 35);
    assert.equal(ed._form.computeLabel({ name: "jepx_cheap" }), tc.STRINGS.en.jepx_cheap);
  }
});

// The editor's fields follow the mode the card computes: Japan with `source: jepx`, else France.
const FRENCH_ONLY = ["today_entity", "tomorrow_entity", "offpeak_entity", "offpeak_hours", "indexes", "prices", "subscription", "currency", "days_left_entities"];
const JP_ONLY = ["spot_entity", "regulated_entity", "area", "jepx_cheap", "jepx_expensive"];
const editorOf = (Editor, hass, config = {}) => {
  const ed = new Editor();
  ed.hass = hass;
  ed.setConfig(config);
  const flat = () => ed._form.schema.flatMap((f) => (f.type === "grid" ? f.schema : [f]));
  return { ed, field: (n) => flat().find((f) => f.name === n), names: () => flat().map((f) => f.name) };
};

test("Japan: the editor shows the Japan fields only, in both cards", () => {
  for (const Editor of [tc.TempoCardEditor, tc.TempoMiniCardEditor]) {
    for (const [hass, config] of [[jpHass(), { source: "jepx" }], [makeHass(), { source: "jepx" }]]) {
      const { names, field } = editorOf(Editor, hass, config);
      for (const n of FRENCH_ONLY) assert.ok(!names().includes(n), n);
      for (const n of ["title", "source", ...JP_ONLY, "illustration", "show_title", "show_subtitle", "show_period", "show_season", "show_cost", "illustration_theme", "collapsed", "language"]) assert.ok(names().includes(n), n);
      assert.equal(names().includes("zoom"), Editor === tc.TempoMiniCardEditor);
      assert.deepEqual(plain(field("spot_entity").selector), { entity: { integration: "eco2mix", domain: "sensor" } });
      assert.deepEqual(plain(field("regulated_entity").selector), { entity: { integration: "eco2mix", domain: "sensor" } });
    }
  }
});

test("Japan: the editor's area list is the discovered areas, and it says which entity was detected", () => {
  const k = "sensor.kansai_spot";
  const two = jpHass({
    extraEntities: { [k]: { entity_id: k, platform: "eco2mix", device_id: "kansai", translation_key: "jp_spot_price" } },
    extraStates: { [k]: { entity_id: k, state: "10", attributes: { area: "kansai" } } },
  });
  const opts = (config) => plain(editorOf(tc.TempoCardEditor, two, { source: "jepx", ...config }).field("area").selector.select.options);
  assert.deepEqual(opts({}), [{ value: "", label: "Automatic" }, { value: "kansai", label: "Kansai" }, { value: "tokyo", label: "Tokyo" }]);
  assert.deepEqual(opts({ language: "ja" }).map((o) => o.label), ["自動", "関西", "東京"]);
  // An area set in YAML stays listed (no zone has that area).
  assert.ok(opts({ area: "hokkaido" }).some((o) => o.value === "hokkaido"));
  const helper = (config, name) => editorOf(tc.TempoCardEditor, jpHass(), { source: "jepx", ...config }).ed._form.computeHelper({ name });
  assert.equal(helper({}, "spot_entity"), `Detected: ${JP_SPOT}`);
  assert.equal(helper({}, "regulated_entity"), `Detected: ${JP_REGULATED}`);
  assert.equal(helper({ language: "ja" }, "spot_entity"), `自動検出：${JP_SPOT}`);
  assert.equal(helper({ spot_entity: JP_SPOT }, "spot_entity"), undefined);
});

test("Japan: the editor words the options the Japan way", () => {
  const { ed, field } = editorOf(tc.TempoMiniCardEditor, jpHass(), { source: "jepx" });
  assert.equal(ed._form.computeLabel({ name: "show_period" }), "Current 30-minute slot");
  assert.equal(ed._form.computeLabel({ name: "show_season" }), "Today's 48 slots");
  assert.equal(ed._form.computeLabel({ name: "show_cost" }), "Regulated tariff");
  assert.deepEqual(plain(field("collapsed").selector.select.options).map((o) => o.label), ["Current 30-minute slot", "Today's 48 slots", "Regulated tariff"]);
  const ja = editorOf(tc.TempoCardEditor, jpHass(), { source: "jepx", language: "ja" }).ed;
  assert.equal(ja._form.computeLabel({ name: "show_period" }), "現在の30分コマ");
  assert.equal(ja._form.computeLabel({ name: "show_season" }), "今日の48コマ");
  assert.equal(ja._form.computeLabel({ name: "show_cost" }), "規制料金");
});

test("France: the editor keeps its original fields, plus the source", () => {
  for (const Editor of [tc.TempoCardEditor, tc.TempoMiniCardEditor]) {
    const { names, field, ed } = editorOf(Editor, makeHass(), {});
    for (const n of ["title", "source", "today_entity", "tomorrow_entity", "offpeak_entity", "offpeak_hours", "indexes", "prices", "subscription", "currency", "days_left_entities", "illustration_theme", "collapsed", "language"]) assert.ok(names().includes(n), n);
    for (const n of JP_ONLY) assert.ok(!names().includes(n), n);
    assert.equal(ed._form.computeLabel({ name: "show_period" }), "Current period");
    assert.deepEqual(plain(field("collapsed").selector.select.options).map((o) => o.label), ["Current period", "Season days left", "Estimated cost"]);
    // The French fields stay with the Japan sensors there.
    const forced = editorOf(Editor, jpHass(), {}).names();
    assert.ok(forced.includes("today_entity") && !forced.includes("spot_entity"));
  }
});

test("the editor's fields follow `source`, and the YAML stays minimal", () => {
  const { ed, names } = editorOf(tc.TempoCardEditor, jpHass(), { source: "jepx" });
  assert.ok(names().includes("spot_entity"));
  const change = (value) => {
    ed._form.listeners["value-changed"]({ detail: { value }, stopPropagation() {} });
    const config = plain(ed.events.at(-1).detail.config);
    // What Home Assistant does with the new configuration.
    ed.setConfig(config);
    return config;
  };
  assert.deepEqual(change({ ...ed._form.data, source: "tempo" }), {});
  assert.ok(names().includes("today_entity") && !names().includes("spot_entity"));
  assert.deepEqual(change({ ...ed._form.data, source: "jepx" }), { source: "jepx" });
  assert.ok(names().includes("spot_entity") && !names().includes("today_entity"));
  assert.deepEqual(change({ ...ed._form.data, area: "tokyo", jepx_cheap: 18 }), { source: "jepx", area: "tokyo", jepx_cheap: 18 });
  assert.deepEqual(change({ ...ed._form.data, area: "" }), { source: "jepx", jepx_cheap: 18 });
  const french = editorOf(tc.TempoCardEditor, makeHass(), {});
  french.ed._form.listeners["value-changed"]({ detail: { value: { ...french.ed._form.data, source: "jepx" } }, stopPropagation() {} });
  french.ed.setConfig(plain(french.ed.events.at(-1).detail.config));
  assert.ok(french.names().includes("spot_entity") && !french.names().includes("today_entity"));
});

test("Japan: the mini card's pill says the short text while tomorrow is unknown, the full card the long one", async () => {
  const mini = await jpCard({}, { tomorrow: false, mini: true });
  assert.match(html(mini.card), /<span class="v">Not published yet<\/span>/);
  assert.doesNotMatch(html(mini.card), /<span class="v">Not published yet \(/);
  assert.match(html((await jpCard({}, { tomorrow: false })).card), /Not published yet \(around 10:00\)/);
  assert.match(html((await jpCard({ language: "ja" }, { tomorrow: false, mini: true })).card), /<span class="v">未発表<\/span>/);
  for (const [l, table] of Object.entries(tc.STRINGS)) assert.ok(table.jp_unknown_short && !/[(（]/.test(table.jp_unknown_short), l);
});

test("Japan: a Japanese duration has no space between the number and its unit, the other languages keep theirs", async () => {
  const ja = html((await jpCard({ language: "ja" })).card);
  assert.match(ja, /あと\d+分で終了/);
  assert.doesNotMatch(ja, /あと\d+\s+分/);
  assert.match(html((await jpCard()).card), /ends in \d+ min/);
});
