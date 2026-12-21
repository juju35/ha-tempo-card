// Mock Home Assistant data for the screenshots and the tests: RTE Tempo (colors, days left, off-peak flag) and a
// Linky read by Linky TIC in historic Tempo mode (six indexes), on Thursday 12 November 2026, a white day before a red one
// (red days fall on weekdays from November to March, never on a weekend or a public holiday such as 11 November).
const sensor = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes });

export const states = {};
export const entities = {};
const add = (platform, s, extra = {}) => {
  states[s.entity_id] = s;
  entities[s.entity_id] = { entity_id: s.entity_id, platform, device_id: platform, ...extra };
};

add("rtetempo", sensor("sensor.rte_tempo_couleur_actuelle", "Blanc", { friendly_name: "RTE Tempo Couleur actuelle", options: ["Bleu", "Blanc", "Rouge", "inconnu"] }));
add("rtetempo", sensor("sensor.rte_tempo_couleur_actuelle_visuel", "⚪", { friendly_name: "RTE Tempo Couleur actuelle (visuel)" }));
add("rtetempo", sensor("sensor.rte_tempo_prochaine_couleur", "Rouge", { friendly_name: "RTE Tempo Prochaine couleur", options: ["Bleu", "Blanc", "Rouge", "inconnu"] }));
add("rtetempo", sensor("sensor.rte_tempo_prochaine_couleur_visuel", "🔴", { friendly_name: "RTE Tempo Prochaine couleur (visuel)" }));
add("rtetempo", sensor("sensor.rte_tempo_prochaine_couleur_changement", "2026-11-13T05:00:00+00:00", { friendly_name: "RTE Tempo Prochaine couleur (changement)", device_class: "timestamp" }));
add("rtetempo", sensor("sensor.rte_tempo_heures_creuses_changement", "2026-11-12T21:00:00+00:00", { friendly_name: "RTE Tempo Heures Creuses (changement)", device_class: "timestamp" }));
add("rtetempo", sensor("sensor.rte_tempo_cycle_jours_restants_bleu", "235", { friendly_name: "RTE Tempo Cycle Jours restants (non planifiés) Bleu", unit_of_measurement: "j" }));
add("rtetempo", sensor("sensor.rte_tempo_cycle_jours_restants_blanc", "37", { friendly_name: "RTE Tempo Cycle Jours restants (non planifiés) Blanc", unit_of_measurement: "j" }));
add("rtetempo", sensor("sensor.rte_tempo_cycle_jours_restants_rouge", "19", { friendly_name: "RTE Tempo Cycle Jours restants (non planifiés) Rouge", unit_of_measurement: "j" }));
add("rtetempo", sensor("binary_sensor.rte_tempo_heures_creuses", "off", { friendly_name: "RTE Tempo Heures Creuses" }));

const INDEXES = [
  ["bluehc", "sensor.linky_index_tempo_blue_days_off_peak_hours", 4821.4],
  ["bluehp", "sensor.linky_index_tempo_blue_days_peak_hours", 7310.9],
  ["whitehc", "sensor.linky_index_tempo_white_days_off_peak_hours", 912.6],
  ["whitehp", "sensor.linky_index_tempo_white_days_peak_hours", 1288.2],
  ["redhc", "sensor.linky_index_tempo_red_days_off_peak_hours", 402.8],
  ["redhp", "sensor.linky_index_tempo_red_days_peak_hours", 515.3],
];
for (const [key, id, v] of INDEXES) {
  add("linkytic", sensor(id, String(v), { unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" }), { translation_key: `index_tempo_${key}` });
}
add("linkytic", sensor("sensor.linky_current_pricing_period", "HPJW"), { translation_key: "current_tarif" });
add("linkytic", sensor("sensor.linky_next_day_color", "ROUG"), { translation_key: "tomorrow_color" });

export const hassConfig = { time_zone: "Europe/Paris" };

// Daily energy of each index this month (recorder/statistics_during_period, period "day", type "change"): the
// colors of the days 1 to 12 November (red on Monday 9 and Tuesday 10), today (12th) counted until mid-afternoon.
// With tomorrow's red day and four white days in October, the season has placed 65 blue, 6 white and 3 red days.
const NOV = "BBBWBBBBRRBW";
const DAILY = { hc: [6.8, 7.4, 6.1, 7.9, 6.5, 7.2, 6.9, 7.7, 5.3, 5.0, 6.6, 5.4], hp: [10.2, 9.6, 11.4, 12.8, 9.9, 10.7, 11.1, 9.4, 6.4, 6.1, 10.1, 4.3] };
export const statistics = {};
INDEXES.forEach(([key, id]) => {
  const color = key[0].toUpperCase();
  const period = key.slice(-2);
  statistics[id] = [...NOV].map((c, i) => ({
    start: Date.UTC(2026, 10, i + 1) - 3600000,
    end: Date.UTC(2026, 10, i + 2) - 3600000,
    change: c === color ? DAILY[period][i] : 0,
  }));
});

// Instants of the captures (Paris time): mid-afternoon at peak hours, late evening off-peak, morning before
// tomorrow's color is published.
export const AFTERNOON = "2026-11-12T15:42:00+01:00";
export const NIGHT = "2026-11-12T23:10:00+01:00";
export const MORNING = "2026-11-12T09:30:00+01:00";

const color = (today, tomorrow) => ({
  "sensor.rte_tempo_couleur_actuelle": { state: today },
  "sensor.rte_tempo_prochaine_couleur": { state: tomorrow },
});
// Overrides of the animated states, one per animation.
export const blueDay = color("Bleu", "Bleu");
export const whiteDay = color("Blanc", "Rouge");
export const redDay = { ...color("Rouge", "Blanc"), "sensor.linky_current_pricing_period": { state: "HPJR" } };
export const offPeak = { ...color("Bleu", "Blanc"), "binary_sensor.rte_tempo_heures_creuses": { state: "on" }, "sensor.linky_current_pricing_period": { state: "HCJB" } };
export const pending = { ...color("Bleu", "inconnu"), "sensor.linky_next_day_color": { state: "----" } };

// Japan (JEPX, the éCO2mix integration): Tokyo on Tuesday 22 December 2026 at 17:42 JST, the 17:30 slot running. Kept apart
// from the French mocks above: its own states, registry and Home Assistant config (the screenshot variant "jp").
export const JP_NOW = "2026-12-22T17:42:00+09:00";
export const JP_SPOT = "sensor.denki_yoho_tokyo_prix_spot_jepx";
export const JP_REGULATED = "sensor.denki_yoho_tokyo_tarif_reglemente_1re_tranche";
const JP_BASE = [13, 12, 12, 11.5, 11.5, 12.5, 16, 24, 29, 27, 22, 17, 13, 12, 14, 19, 27, 35, 39, 37, 31, 26, 20, 16];
const jpIso = (ms) => `${new Date(ms + 9 * 3600000).toISOString().slice(0, 19)}+09:00`;
const jpSlots = (day, k) =>
  Array.from({ length: 48 }, (_, i) => ({ start: jpIso(Date.parse(`${day}T00:00:00+09:00`) + i * 1800000), price: Math.round(JP_BASE[i >> 1] * k * 100 + (i % 2 ? 40 : 0)) / 100 }));
const jpStats = (slots) => {
  const p = slots.map((s) => s.price);
  return { min: Math.min(...p), max: Math.max(...p), average: Math.round((p.reduce((a, b) => a + b, 0) / p.length) * 100) / 100 };
};

// `tomorrow: false` is the morning before JEPX publishes tomorrow's prices (around 10:00 JST).
export const jpData = ({ tomorrow = true } = {}) => {
  const today = jpSlots("2026-12-22", 1);
  const next = tomorrow ? jpSlots("2026-12-23", 0.8) : [];
  const t = jpStats(today);
  const n = next.length ? jpStats(next) : { min: null, max: null, average: null };
  const slot = today[35];
  const data = { states: {}, entities: {}, hassConfig: { time_zone: "Asia/Tokyo" } };
  const add = (entity_id, translation_key, state, attributes) => {
    data.states[entity_id] = { entity_id, state: String(state), attributes };
    data.entities[entity_id] = { entity_id, platform: "eco2mix", device_id: "tokyo", translation_key };
  };
  add(JP_SPOT, "jp_spot_price", slot.price, {
    friendly_name: "Denki Yoho Tokyo Prix spot JEPX",
    unit_of_measurement: "JPY/kWh",
    area: "tokyo",
    slot_start: slot.start,
    slot_end: jpIso(Date.parse(slot.start) + 1800000),
    system_price: 17.3,
    today_min: t.min,
    today_max: t.max,
    today_average: t.average,
    today,
    tomorrow_min: n.min,
    tomorrow_max: n.max,
    tomorrow_average: n.average,
    tomorrow: next,
  });
  add(JP_REGULATED, "jp_regulated_price", 29.85, {
    friendly_name: "Denki Yoho Tokyo Tarif réglementé 1re tranche",
    unit_of_measurement: "JPY/kWh",
    area: "tokyo",
    retailer: "東京電力エナジーパートナー",
    plan: "従量電灯B",
    tiers: [
      { up_to_kwh: 120, price: 29.85 },
      { up_to_kwh: 300, price: 36.45 },
      { up_to_kwh: null, price: 40.54 },
    ],
    minimum_charge: null,
    minimum_kwh: null,
    effective: "2026-11-01",
    source_url: "https://www.tepco.co.jp/ep/private/plan/chargelist01.html",
    excludes: ["燃料費調整額", "再エネ賦課金"],
  });
  return data;
};
export const jp = jpData();
