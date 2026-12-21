// ---------------------------------------------------------------------------
// Japan (JEPX spot price of the éCO2mix integration)
// ---------------------------------------------------------------------------
import { num, valid, wall } from "./helpers.js";

export const JP_TZ = "Asia/Tokyo";
export const JP_SLOT_MS = 30 * 60000;
// Day level from the daily average spot price, JPY/kWh: below JP_CHEAP blue, below JP_EXPENSIVE white, else red.
export const JP_CHEAP = 20;
export const JP_EXPENSIVE = 35;

// Regulated tariff of the ten areas (the standard residential plan, per kWh in JPY, tax included, without the fuel cost
// adjustment and the renewable energy surcharge): the grid shown without the integration's regulated sensor.
const jpTiers = (...tiers) => tiers.map(([up_to_kwh, price]) => ({ up_to_kwh, price }));
export const JP_REGULATED_TARIFFS = {
  hokkaido: { retailer: "北海道電力", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 35.77], [280, 42.06], [null, 45.78]), effective: "2026-11-01", source: "https://www.hepco.co.jp/home/price/ratemenu/meterratelight.html" },
  tohoku: { retailer: "東北電力", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 31.01], [300, 37.76], [null, 41.71]), effective: "2026-11-01", source: "https://www.tohoku-epco.co.jp/dprivate/plan/home/lightb/" },
  tokyo: { retailer: "東京電力エナジーパートナー", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 29.85], [300, 36.45], [null, 40.54]), effective: "2026-11-01", source: "https://www.tepco.co.jp/ep/private/plan/chargelist01.html" },
  chubu: { retailer: "中部電力ミライズ", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 21.25], [300, 25.73], [null, 28.68]), effective: "2026-11-01", source: "https://miraiz.chuden.co.jp/home/electric/menu/basic/meterrate_hba/" },
  hokuriku: { retailer: "北陸電力", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 30.86], [300, 34.75], [null, 36.46]), effective: "2024-04-01", source: "https://www.rikuden.co.jp/ryokin/minsei.html" },
  kansai: { retailer: "関西電力", plan: "従量電灯A", minimum_charge: 763.81, minimum_kwh: 15, tiers: jpTiers([120, 20.89], [300, 26.29], [null, 29.27]), effective: "2026-11-01", source: "https://kepco.jp/ryokin/menu/dento_a/" },
  chugoku: { retailer: "中国電力", plan: "従量電灯A", minimum_charge: 983.37, minimum_kwh: 15, tiers: jpTiers([120, 33.32], [300, 40.0], [null, 42.12]), effective: "2026-11-01", source: "https://www.energia.co.jp/elec/h_menu/pricelist/pricelist1.html" },
  shikoku: { retailer: "四国電力", plan: "従量電灯A", minimum_charge: 953.13, minimum_kwh: 11, tiers: jpTiers([120, 31.42], [300, 38.04], [null, 41.55]), effective: "2026-11-01", source: "https://www.yonden.co.jp/customer/price/plan/juryo_a.html" },
  kyushu: { retailer: "九州電力", plan: "従量電灯B", minimum_charge: null, minimum_kwh: null, tiers: jpTiers([120, 18.33], [300, 23.93], [null, 26.93]), effective: "2026-11-01", source: "https://customer.kyuden.co.jp/ja/electricity/home-plan/jyuryo-b.html" },
  okinawa: { retailer: "沖縄電力", plan: "従量電灯", minimum_charge: 767.82, minimum_kwh: 10, tiers: jpTiers([120, 42.06], [300, 47.6], [null, 49.58]), effective: null, source: "https://www.okiden.co.jp/individual/price-menu/specific/" },
};

// The zones of the éCO2mix integration, found in the entity registry by platform and translation key and grouped by
// device (never by entity id, which follows the language of Home Assistant): [{ spot, regulated }] (entity ids).
export const JP_REGISTRY = new WeakMap();
export const jpRegistry = (hass) => {
  const build = () => {
    const by = new Map();
    for (const e of Object.values(hass.entities || {})) {
      if (e.platform !== "eco2mix" || !e.entity_id) continue;
      const slot = { jp_spot_price: "spot", jp_regulated_price: "regulated" }[e.translation_key];
      if (!slot) continue;
      const key = e.device_id ?? "";
      if (!by.has(key)) by.set(key, {});
      by.get(key)[slot] ??= e.entity_id;
    }
    return [...by.values()].filter((z) => z.spot);
  };
  if (!hass.entities) return build();
  let hit = JP_REGISTRY.get(hass.entities);
  if (!hit) JP_REGISTRY.set(hass.entities, (hit = build()));
  return hit;
};

// The zones with a state, by area name: [{ spot, regulated, area }].
export const jpZones = (hass) =>
  jpRegistry(hass)
    .filter((z) => hass.states[z.spot])
    .map((z) => ({ ...z, area: String(hass.states[z.spot].attributes?.area ?? "").toLowerCase() }))
    .sort((a, b) => (a.area < b.area ? -1 : a.area > b.area ? 1 : a.spot < b.spot ? -1 : 1));

// The Japan sources the card reads, or null for the French card: { area, spot, regulated } (entity ids, the options
// first). Japan when a spot price sensor is found (or set) or `source: jepx` forces it; `source: tempo` forces France.
export const jpSources = (hass, config) => {
  const c = config || {};
  if (c.source === "tempo") return null;
  const opt = (v) => (typeof v === "string" && v.includes(".") ? v : null);
  const zones = jpZones(hass);
  const want = String(c.area ?? "").trim().toLowerCase();
  const own = opt(c.spot_entity);
  const zone = (own ? zones.find((z) => z.spot === own) : want ? zones.find((z) => z.area === want) : zones[0]) ?? null;
  const spot = own || zone?.spot || null;
  if (!spot && c.source !== "jepx") return null;
  const area = String(hass.states[spot]?.attributes?.area || want || zone?.area || "").toLowerCase();
  return { area, spot, regulated: opt(c.regulated_entity) || zone?.regulated || null };
};

// The areas' names: Japanese in Japanese, else the romanized area key ("Tokyo").
const JP_AREA_JA = { hokkaido: "北海道", tohoku: "東北", tokyo: "東京", chubu: "中部", hokuriku: "北陸", kansai: "関西", chugoku: "中国", shikoku: "四国", kyushu: "九州", okinawa: "沖縄" };
export const jpAreaName = (area, language) => (language === "ja" && JP_AREA_JA[area]) || area.charAt(0).toUpperCase() + area.slice(1);

// Level of a price (or an average): blue below `cheap`, white below `expensive`, red from there; null when unknown.
export const jpLevel = (price, cheap = JP_CHEAP, expensive = JP_EXPENSIVE) => (price === null || price === undefined || !Number.isFinite(price) ? null : price < cheap ? "blue" : price < expensive ? "white" : "red");

// Day of an instant in Japan, as a number (20261222).
export const jpDayKey = (ms) => {
  const w = wall(ms, JP_TZ);
  return w.y * 10000 + w.mo * 100 + w.d;
};

// The slots of an attribute ([{ start, price }]), placed by their ISO start: [{ start, end, price }] in order.
export const jpSlots = (list) =>
  (Array.isArray(list) ? list : [])
    .map((e) => ({ start: Date.parse(e?.start), price: num(e?.price) }))
    .filter((s) => Number.isFinite(s.start))
    .map((s) => ({ ...s, end: s.start + JP_SLOT_MS }))
    .sort((a, b) => a.start - b.start);

export const jpMean = (slots) => {
  const p = slots.map((s) => s.price).filter((v) => v !== null);
  return p.length ? p.reduce((a, b) => a + b, 0) / p.length : null;
};

// Everything the cards show of the spot price at `now`: today's and tomorrow's average and level, the current slot with
// its price and the next one, the cheapest slot left, and today's and tomorrow's slots.
export const jpRead = (hass, config, jp, now) => {
  const c = config || {};
  const cheap = num(c.jepx_cheap) ?? JP_CHEAP;
  const expensive = num(c.jepx_expensive) ?? JP_EXPENSIVE;
  const st = jp.spot ? hass.states[jp.spot] : null;
  const a = valid(st) ? st.attributes || {} : {};
  const byStart = new Map();
  for (const s of [...jpSlots(a.today), ...jpSlots(a.tomorrow)]) byStart.set(s.start, s);
  const all = [...byStart.values()].sort((x, y) => x.start - y.start);
  const todayKey = jpDayKey(now);
  const tomorrowKey = jpDayKey(now + 86400000);
  const todaySlots = all.filter((s) => jpDayKey(s.start) === todayKey);
  const tomorrowSlots = all.filter((s) => jpDayKey(s.start) === tomorrowKey);
  // The sensor's own average, when its list is that day's (just after midnight it may not have refreshed yet: the
  // "tomorrow" list is then today's); else the mean of the slots.
  const avgOf = (listKey, avgKey, key, slots) => {
    const first = jpSlots(a[listKey])[0];
    const mine = first ? jpDayKey(first.start) === key : slots.length === 0;
    return (mine ? num(a[avgKey]) : null) ?? jpMean(slots);
  };
  const todayAvg = avgOf("today", "today_average", todayKey, todaySlots);
  const tomorrowAvg = avgOf("tomorrow", "tomorrow_average", tomorrowKey, tomorrowSlots);
  const cur = all.find((s) => now >= s.start && now < s.end);
  const start = cur?.start ?? Math.floor(now / JP_SLOT_MS) * JP_SLOT_MS;
  const end = start + JP_SLOT_MS;
  const reported = num(valid(st) ? st.state : null);
  const price = (Date.parse(a.slot_start) === start ? reported : null) ?? cur?.price ?? reported;
  const next = all.find((s) => s.start === end) ?? null;
  const lowest = (slots) => slots.reduce((best, s) => (s.price !== null && (!best || s.price < best.price) ? s : best), null);
  const today = lowest(todaySlots.filter((s) => s.start >= start));
  const tom = lowest(tomorrowSlots);
  const cheapest = tom && (!today || tom.price < today.price) ? { slot: tom, tomorrow: true } : today ? { slot: today, tomorrow: false } : null;
  return {
    cheap,
    expensive,
    price,
    start,
    end,
    next,
    cheapest,
    todayAvg,
    tomorrowAvg,
    todaySlots,
    tomorrowSlots,
    today: jpLevel(todayAvg, cheap, expensive),
    tomorrow: jpLevel(tomorrowAvg, cheap, expensive),
    // Above today's average: the "peak" state of the picture (sun, faster current, warning on a red day).
    peak: price !== null && todayAvg !== null && price > todayAvg,
  };
};

// The regulated tariff to show: the sensor's when it has one, else the built-in grid of the area:
// { retailer, plan, tiers: [{ up_to_kwh, price }], minimum_charge, minimum_kwh, effective, entity } or null.
export const jpTariff = (hass, jp) => {
  const st = jp.regulated ? hass.states[jp.regulated] : null;
  const ok = valid(st);
  const a = ok ? st.attributes || {} : {};
  const clean = (list) =>
    (Array.isArray(list) ? list : [])
      .map((t) => ({ up_to_kwh: num(t?.up_to_kwh), price: num(t?.price) }))
      .filter((t) => t.price !== null);
  let tiers = clean(a.tiers);
  const built = JP_REGULATED_TARIFFS[jp.area] || null;
  const from = tiers.length ? a : built || {};
  if (!tiers.length) tiers = clean(built?.tiers);
  if (!tiers.length && ok && num(st.state) !== null) tiers = [{ up_to_kwh: null, price: num(st.state) }];
  if (!tiers.length) return null;
  return {
    retailer: from.retailer || "",
    plan: from.plan || "",
    tiers,
    minimum_charge: num(from.minimum_charge),
    minimum_kwh: num(from.minimum_kwh),
    effective: from.effective || null,
    entity: ok ? jp.regulated : null,
  };
};
