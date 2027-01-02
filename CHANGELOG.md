# Changelog

## 1.4.1 - 2027-01-02

### Fixes
- The icon of the header is now the one of the project: a calendar, for the days of each color, instead of a lightning bolt.

## 1.4.0 - 2027-01-01

### Features
- **`animations: false`**: stops everything that moves in one card, its animations and its transitions, and keeps its states and its buttons. In YAML and in the visual editor, for the full card and the mini card. Nothing changes without it, and the reduced motion setting of the system still stops them everywhere.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.3.1 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.

## 1.3.0 - 2026-12-22

### Features
- The illustrated header is redrawn, day and night: a lattice pylon feeding a stone house whose roof, current and glow take the color of the day.
- Every state keeps its animation: the sun at peak hours, the moon and the lit windows off-peak, the current faster as the day gets dearer, the warning on a red day at peak hours.
- The picture fades in right of the text, whatever the length of the title and the width of the card.

## 1.2.0 - 2026-12-22

### Features
- **Japan (JEPX) mode** for the Tempo card and the Tempo mini card, chosen with `source: jepx` (the card never switches on its own): with the Japan sensors of the éCO2mix fork (found in the entity registry by platform and translation key, grouped by device; new `area`, `spot_entity`, `regulated_entity` and `source` options) the cards show the JEPX spot price. The day level comes from the day's average price with two thresholds, `jepx_cheap` (20 JPY/kWh) and `jepx_expensive` (35), both in the visual editor; the blue / white / red colors stay and the levels read **Cheap**, **Normal**, **Expensive**. The subtitle shows the price of the current 30-minute slot; the period section follows that slot (countdown, next slot, cheapest slot left); the season section becomes today's 48 slots (tomorrow's below once published, around 10:00 JST); the cost section becomes the regulated tariff, from the integration's sensor or from a grid of the ten areas built into the card. Without `source: jepx` the French card is unchanged, even with the Japan sensors installed.
- **Japanese** (`ja`, 日本語): the cards and their visual editors.

## 1.1.10 - 2026-12-10

### Fixes
- Translations: a card built before its language had loaded — masonry view, a view kept in cache, a cold start of the mobile app — is now redrawn in that language once it is in, attached to the page or not; a language file that fails to load is fetched again (after 1, 2, 4, 8 then 16 s); the language picked in Home Assistant is fetched at start-up as well as the page's. The visual editor's labels and options follow too.
- Today / tomorrow tiles use the 10 px tile radius of the ha-* cards.

## 1.1.9 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a quarter of a pixel kept the old placement, the title cut beside the label.
- Status pill: a title cut by less than a pixel is now seen — its whole width is measured from its text (fractional), not from the whole-pixel scroll and client widths.

## 1.1.8 - 2026-11-27

### Fixes
- Updates of Home Assistant no longer rewrite the whole card: it is brought up to date in place, so the page no longer jumps under you, the animations no longer start over and the focus, hover and inner scroll stay.

## 1.1.7 - 2026-11-27

### Fixes
- Idle states use the theme's secondary text colour (`--secondary-text-color`), like every ha-* card.

## 1.1.6 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/` (entry `src/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 1.1.5 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 1.1.4 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 1.1.3 - 2026-11-20

### Fixes
- Estimated cost: when the long-term statistics cannot be read (recorder unavailable, request refused), the tiles show "—" instead of a cost of zero (or the subscription alone), and a refresh that fails keeps the figures already read until the next try.
- Masonry view: the card asks for the room it really takes (its drawn height, with hidden or folded sections) instead of a fixed 7 rows, and tells the view when a section is folded or unfolded.

## 1.1.2 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 1.1.1 - 2026-11-17

### Fixes
- Illustrated header in Safari (WebKit): the pylon and the house gets an explicit width, so that WebKit no longer sizes the picture from an SVG's default 300 px width and lays it over the title.

## 1.1.0 - 2026-11-17

### Features
- Illustrated header on both cards (90 px), in the style of the other cards: the title and the current price on a sky at the left, the pylon feeding the house on the right, standing on a 10 px lawn strip that runs edge to edge. The roof, the current and the glow take the color of the day; the sun shines at peak hours and the moon off-peak; the current comes in from afar and flows faster as the day gets dearer; the warning flashes on a red day at peak hours.
- Night sky after sunset (`sun.sun`) or with the dark theme, forced with `illustration_theme: day | night`; `illustration: false` keeps the classic header (and the picture beside the days on the full card).
- The header icon tells the status: the color of the day, deep at peak hours and light off-peak, grey while unknown; it pulses on a red day at peak hours.
- New options in the visual editor of both cards.
- The status pill (a dot in the day's color and the current period) sits on the title row right after the title only when the whole title and its whole label fit there (measured, in every language); otherwise on its own line under the subtitle (then kept to one line), and only its dot when even that does not fit in the banner above the lawn or beside the picture, or on a card 200 px wide or less. The same rule on the classic header. The mini card's detail button sits in the banner's top-right corner, in the frosted style of the other cards.
- Night picture with the dark theme even while the sun is up (a day picture would glare on a dark dashboard); `illustration_theme: day | night` still forces one.

## 1.0.3 - 2026-11-14

### Changes
- Redrawn scene, in the style of the appliances of the other cards: a steel pylon with its insulators, a house with a lit front, a shaded side, dark glass windows and a Linky meter, and a glow on the floor in the color of the day (golden off-peak). The current runs as glowing beads, the sun has a soft halo, the moon is a crescent with its halo, and the warning on a red day at peak hours is a badge on the roof. Every animation still loops in 2.4 s and stops with `prefers-reduced-motion`.

## 1.0.2 - 2026-11-14

### Fixes
- `currency` is now in the visual editor of both cards.
- The mini card's visual editor now offers the full card's options its detail view uses (`show_period`, `show_season`, `show_cost`, `collapsed`): they could only be set in YAML.

## 1.0.1 - 2026-11-13

### Fixes
- Folding back on a tap elsewhere now works on iOS (Safari and the companion app): a tap on something that is not clickable sent no click to the page, so the detailed view of the mini card and the unfolded sections stayed open. The press and the release are caught instead; a slider dragged out of the card and a scroll do not fold anything.
- Leaving the card (another dashboard view, a conditional card hidden) brings it back in its default state.
- Clicks lost under an update: Home Assistant updates the card several times a second, and an update that rewrote the card between the press and the release replaced the element pressed, so that the click landed on the card itself and did nothing. The card is no longer rewritten while a press is in progress; the pending update is drawn at the click, or right after the release.
- Focus ring after a mouse click: the focus was put back on the clicked element after each update, which drew the focus ring. It is now kept across updates only for the keyboard (and in a text field).

## 1.0.0 - 2026-11-13

### Features
- **Tempo Card** (`custom:tempo-card`): colors of today and tomorrow (animated), current off-peak / peak period with its hours, progress and countdown, current and next price per kWh, days left of each color in the season, and estimated cost of the day and of the month from the meter indexes and a configurable price grid (optional monthly subscription).
- **Tempo Mini Card** (`custom:tempo-mini-card`): today and tomorrow as two colored pills and the current period, with a detail button that switches to the full card's content and back (a click elsewhere brings the compact view back).
- Animated scene: a pylon feeds a house under the sky of the period (turning sun at peak hours, moon and twinkling stars off-peak), the current flows faster as the day gets dearer, a warning bolt flashes on a red day at peak hours; today's disc ripples (blue), shimmers (white) or pulses (red) and tomorrow's turns while its color is not published. Everything stops with `prefers-reduced-motion`.
- Entities found automatically from the entity registry: RTE Tempo, Tarif EDF, EDF Tempo, Linky TIC and a ZLinky_TIC in Zigbee2MQTT; every entity can also be set in the options.
- Estimated cost from the long-term statistics of the six Tempo indexes; default price grid of the EDF regulated Tempo prices of 1 August 2026, prices can be numbers or price entities.
- Collapsible sections (period, season, cost) folding back on a click elsewhere, visual editor for both cards, light and dark themes.
- 22 languages: English in the bundle, every other language in its own file loaded on demand.
