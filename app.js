// Map of ZET/HŽ stops and Bajs bike stations. Shared constants and pure helpers live in lib.js.
// Station data starts from static files built by tools/build_data.py; Bajs stations and counts
// refresh live from the Bajs (nextbike) GBFS feeds.

const ZAGREB_CENTER = [45.8131, 15.9772];
const NEARBY_BAJS = 3;
const NEARBY_STOPS = 4;

// Station colours are --tram, --bus, --train and --bajs in style.css, so they follow light/dark mode.
const ME_COLOR = '#f76707';
const KIND_LABEL = { tram: 'Tram stop', bus: 'Bus stop', train: 'Train station', bajs: 'Bajs station' };

// What each zoom shows. Zoomed out, a stop's platforms share one marker and only the
// busiest bus stops appear; from ZOOM_ALL_STOPS every platform has its own marker.
const ZOOM_ALL_STOPS = 16;
const ZOOM_BUSY_BUSES = 14;
const ZOOM_TRAMS = 12;
const BUSY_BUS_SHARE = 0.1; // the busiest tenth of bus stops, by departures
const MARKER_SIZES = [[16, 15], [14, 12], [0, 7]]; // [from zoom, px]
const MIN_ICON_SIZE = 12; // smaller markers are plain shapes

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const OFM_ATTRIBUTION = `<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ${OSM_ATTRIBUTION}`;
const BASEMAPS = {
  clean: { label: 'Clean', style: 'https://tiles.openfreemap.org/styles/liberty' },
  light: { label: 'Light', style: 'https://tiles.openfreemap.org/styles/positron' },
  detailed: { label: 'Detailed', tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' },
};
const DARK_BASEMAP = { style: 'https://tiles.openfreemap.org/styles/dark', paint: darkPaint };
// Shop/restaurant icons, one-way arrows and road shields clutter the map at city zoom.
const CLUTTER_LAYERS = /^(poi_|road_one_way_arrow|highway-shield|road_shield)/;

// OpenFreeMap's Dark is nearly black; these lift it to a dim slate where streets, parks
// and water stay readable. Keyed by layer id; see darkPaint() for the grouped ones.
const DARK_PAINT = {
  background: { 'background-color': '#24282e' },
  water: { 'fill-color': '#1b2f42' },
  waterway: { 'line-color': '#1b2f42' },
  water_name: { 'text-color': '#7fa3c7', 'text-halo-color': '#1b2f42' },
  landuse_residential: { 'fill-color': '#292e35' },
  landcover_wood: { 'fill-color': '#25332b' },
  landuse_park: { 'fill-color': '#25332b' },
  building: { 'fill-color': '#30363e', 'fill-outline-color': '#3a414a' },
  road_area_pier: { 'fill-color': '#24282e' },
  road_pier: { 'line-color': '#24282e' },
  'aeroway-area': { 'fill-color': '#2c3138' },
  'aeroway-runway': { 'line-color': '#3f4650' },
  'aeroway-taxiway': { 'line-color': '#3b424b' },
  highway_path: { 'line-color': '#3b424b' },
  highway_minor: { 'line-color': '#40474f' },
  highway_major_casing: { 'line-color': '#4a525c' },
  highway_major_inner: { 'line-color': '#515a64' },
  highway_major_subtle: { 'line-color': '#464e58' },
  highway_motorway_casing: { 'line-color': '#58616c' },
  highway_motorway_inner: { 'line-color': '#5f6974' },
  highway_motorway_subtle: { 'line-color': '#464e58' },
  highway_name_other: { 'text-color': '#aab2bb', 'text-halo-color': '#24282e' },
  highway_name_motorway: { 'text-color': '#b8c0c8' },
  railway: { 'line-color': '#4f5761' },
  railway_dashline: { 'line-color': '#24282e' },
  place: { 'text-color': '#c9d0d7', 'text-halo-color': 'rgba(24, 27, 31, 0.8)' },
  boundary: { 'line-color': '#59616b' },
};

function darkPaint(id) {
  if (id.startsWith('railway')) return DARK_PAINT[id.endsWith('dashline') ? 'railway_dashline' : 'railway'];
  if (id.startsWith('place_')) return DARK_PAINT.place;
  if (id.startsWith('boundary_')) return DARK_PAINT.boundary;
  return DARK_PAINT[id];
}

// Icons inside the station markers: 24×24 strokes, like the button icons below.
const MARKER_ICONS = {
  tram: new Path2D('M8 7h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM6 12.5h12M9 7l3-3.5L15 7M9 18l-2 3M15 18l2 3'),
  bus: new Path2D('M7 4h10a2 2 0 0 1 2 2v11H5V6a2 2 0 0 1 2-2zM5 11h14M8 17v2.5M16 17v2.5M8.5 14h.01M15.5 14h.01'),
  train: new Path2D('M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM5 10h14M9 17l-2.5 4M15 17l2.5 4M9 13.5h.01M15 13.5h.01'),
};

const ICONS = {
  layers: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 2 8.5 12 14l10-5.5z"/><path d="m2 13.5 10 5.5 10-5.5"/></svg>',
  locate: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>',
  moon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
};

const clockFormat = new Intl.DateTimeFormat('hr-HR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zagreb' });

let stops = [];
let bajsStations = [];
let bajsStatus = null; // {loaded, stations: Map of station id -> live status}
let bajsStatusRequest = null;
let places = []; // stops + Bajs stations, indexed by place.id for the clickable lists
const palette = {}; // CSS colours of the current mode for canvas drawing

// Filled in init(); hidden layers are remembered between visits.
const layers = { bus: L.layerGroup(), tram: L.layerGroup(), train: L.layerGroup(), bajs: L.layerGroup() };
const hiddenLayers = new Set(readSetting('hiddenLayers', []));

const map = L.map('map', { zoomControl: false, maxZoom: 19 }).setView(ZAGREB_CENTER, 14);
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution('Data: ZET, HŽPP, Bajs | Routes: <a href="https://github.com/motis-project/motis">MOTIS</a> | <a href="https://github.com/zkristo/bajsikl">bajsikl</a>');

// All stations share one canvas: stacked canvases would swallow each other's taps.
// A larger tolerance makes the small markers easier to tap on a phone.
map.createPane('stations').style.zIndex = 410;
const stationsRenderer = L.canvas({ pane: 'stations', tolerance: 8 });

// "My location" sits above the stations but lets taps through to them.
map.createPane('me').style.zIndex = 420;
map.getPane('me').style.pointerEvents = 'none';

// Toast notifications --------------------------------------------------------

let noticeTimer = null;

function showNotice(message, durationMs = 6000) {
  const el = document.getElementById('notice');
  if (!el) return;
  el.textContent = String(message);
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { el.hidden = true; }, durationMs);
}

// Base map -------------------------------------------------------------------

let basemap = null;
let basemapRequest = 0;
let basemapChoice = readSetting('basemap', 'clean');
let theme = readSetting('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
showBasemap();

// Dark mode has its own map style; the "Map style" chips pick the light-mode one.
async function showBasemap() {
  const id = ++basemapRequest;
  let source = theme === 'dark' ? DARK_BASEMAP : BASEMAPS[basemapChoice] || BASEMAPS.clean;
  if (source.style && !webglSupported()) source = BASEMAPS.detailed;
  let layer;
  try {
    layer = await createBasemap(source);
  } catch {
    layer = await createBasemap(BASEMAPS.detailed); // the vector style could not be downloaded
  }
  if (id !== basemapRequest) return;
  if (basemap) map.removeLayer(basemap);
  basemap = layer.addTo(map);
}

function chooseBasemap(key) {
  basemapChoice = key;
  saveSetting('basemap', key);
  if (theme === 'dark') setTheme('light');
  else showBasemap();
  updateMapButtons();
}

function setTheme(value) {
  theme = value;
  saveSetting('theme', value);
  showBasemap();
  updateMapButtons();
}

function updateMapButtons() {
  const dark = theme === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', dark ? '#1f2328' : '#ffffff');
  readPalette();
  for (const place of places) place.marker.redraw();
  document.dispatchEvent(new Event('themechange'));
  const themeButton = document.querySelector('.theme-btn');
  if (themeButton) {
    themeButton.title = dark ? 'Light mode' : 'Dark mode';
    themeButton.setAttribute('aria-label', themeButton.title);
  }
  for (const button of document.querySelectorAll('[data-basemap]')) {
    button.setAttribute('aria-pressed', String(!dark && button.dataset.basemap === basemapChoice));
  }
}

async function createBasemap({ style, tiles, paint }) {
  if (tiles) return L.tileLayer(tiles, { maxZoom: 19, attribution: OSM_ATTRIBUTION });
  const response = await fetch(style);
  if (!response.ok) throw new Error(`Map style: HTTP ${response.status}`);
  const json = await response.json();
  json.layers = json.layers.filter((layer) => !CLUTTER_LAYERS.test(layer.id));
  if (paint) {
    for (const layer of json.layers) Object.assign((layer.paint ??= {}), paint(layer.id));
  }
  return L.maplibreGL({ style: json, attributionControl: { customAttribution: OFM_ATTRIBUTION } });
}

function readPalette() {
  const css = getComputedStyle(document.documentElement);
  for (const kind of ['tram', 'bus', 'train', 'bajs', 'walk', 'alt']) {
    palette[kind] = { fill: css.getPropertyValue(`--${kind}`).trim(), ink: css.getPropertyValue(`--${kind}-ink`).trim() };
  }
  palette.pin = {
    bg: css.getPropertyValue('--pin-bg').trim(),
    ink: css.getPropertyValue('--pin-ink').trim(),
    emptyBg: css.getPropertyValue('--pin-empty-bg').trim(),
    emptyInk: css.getPropertyValue('--pin-empty-ink').trim(),
  };
  palette.stopPill = {
    tram: css.getPropertyValue('--pill-tram').trim(),
    bus: css.getPropertyValue('--pill-bus').trim(),
    bg: css.getPropertyValue('--pill-bg').trim(),
    ink: css.getPropertyValue('--pill-ink').trim(),
    muted: css.getPropertyValue('--pill-muted').trim(),
  };
}

function webglSupported() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

// Map buttons (bottom right) -------------------------------------------------

const LocateControl = L.Control.extend({
  onAdd() {
    const button = L.DomUtil.create('button', 'map-btn');
    button.type = 'button';
    button.title = 'Show my location';
    button.setAttribute('aria-label', 'Show my location');
    button.innerHTML = ICONS.locate;
    L.DomEvent.disableClickPropagation(button);
    L.DomEvent.on(button, 'click', () => map.locate({ setView: true, maxZoom: 16, enableHighAccuracy: true }));
    return button;
  },
});
new LocateControl({ position: 'bottomright' }).addTo(map);

// Layers button with a pop-up panel: which stations to show and the map style.
// (Leaflet's own layers control misfires on touch: the tap that expands it also
// clicks the first checkbox underneath.)
const LayersControl = L.Control.extend({
  onAdd() {
    const container = L.DomUtil.create('div', 'layers-control');
    const chips = [['bajs', 'Bajs'], ['tram', 'Tram'], ['bus', 'Bus'], ['train', 'Train']]
      .map(([kind, label]) => `<button type="button" class="chip" data-layer="${kind}" aria-pressed="${!hiddenLayers.has(kind)}">${legend(kind, label)}</button>`)
      .join('');
    const styles = Object.entries(BASEMAPS)
      .map(([key, { label }]) => `<button type="button" class="chip" data-basemap="${key}" aria-pressed="false">${label}</button>`)
      .join('');
    container.innerHTML = `
      <div class="layers-panel">
        <h4>Show on map</h4>
        <div class="chip-row">${chips}</div>
        <h4>Map style</h4>
        <div class="chip-row">${styles}</div>
      </div>
      <button type="button" class="map-btn" title="Map layers" aria-label="Map layers" aria-expanded="false">${ICONS.layers}</button>`;
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);
    const toggleBtn = container.querySelector('.map-btn');
    const setOpen = (open) => {
      container.classList.toggle('open', open);
      toggleBtn.setAttribute('aria-expanded', String(open));
    };
    toggleBtn.addEventListener('click', () => setOpen(!container.classList.contains('open')));
    for (const chip of container.querySelectorAll('[data-layer]')) {
      chip.addEventListener('click', () => {
        const visible = toggleLayer(chip.dataset.layer);
        chip.setAttribute('aria-pressed', String(visible));
      });
    }
    for (const button of container.querySelectorAll('[data-basemap]')) {
      button.addEventListener('click', () => chooseBasemap(button.dataset.basemap));
    }
    // Any tap outside the panel closes it (map 'click' doesn't fire for taps on stations).
    document.addEventListener('pointerdown', (e) => {
      if (!container.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && container.classList.contains('open')) setOpen(false);
    });
    return container;
  },
});
new LayersControl({ position: 'bottomright' }).addTo(map);

// Light/dark mode; the icon shows the mode a tap switches to. Both icons stay in the
// button and CSS shows one: replacing them mid-tap would let the tap reach the map
// and close any open popup.
const ThemeControl = L.Control.extend({
  onAdd() {
    const button = L.DomUtil.create('button', 'map-btn theme-btn');
    button.type = 'button';
    button.innerHTML = `<span class="to-dark">${ICONS.moon}</span><span class="to-light">${ICONS.sun}</span>`;
    L.DomEvent.disableClickPropagation(button);
    L.DomEvent.on(button, 'click', () => setTheme(theme === 'dark' ? 'light' : 'dark'));
    return button;
  },
});
new ThemeControl({ position: 'bottomright' }).addTo(map);
updateMapButtons();

function toggleLayer(kind) {
  const visible = hiddenLayers.has(kind);
  if (visible) {
    hiddenLayers.delete(kind);
    if (stops.length) {
      layers[kind].addTo(map);
      keepDrawingOrder();
      if ((kind === 'tram' || kind === 'bus') && map.getZoom() >= ZOOM_STOP_PILLS) showDepartures({ immediate: true });
    }
  } else {
    hiddenLayers.add(kind);
    map.removeLayer(layers[kind]);
  }
  saveSetting('hiddenLayers', [...hiddenLayers]);
  return visible;
}

// Stations -------------------------------------------------------------------

Promise.all([loadJson('data/stops.json'), loadJson('data/bajs.json')])
  .then(([stopsData, bajsData]) => init(stopsData.items, bajsData.items))
  .catch((err) => showNotice(`Could not load station data: ${err.message}`, 12000));

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

function makeBajsStation(station) {
  const entry = { ...station, kind: 'bajs', latlng: L.latLng(station.lat, station.lon) };
  entry.marker = new StationMarker(entry.latlng, { renderer: stationsRenderer, kind: 'bajs' })
    .bindPopup(() => bajsPopup(entry));
  return entry;
}

function rebuildPlaces() {
  places = [...stops, ...bajsStations];
  places.forEach((place, id) => { place.id = id; });
}

function init(stopItems, bajsItems) {
  stops = stopItems;
  for (const stop of stops) {
    stop.latlng = L.latLng(stop.lat, stop.lon);
    stop.marker = new StationMarker(stop.latlng, { renderer: stationsRenderer, kind: stop.kind })
      .bindPopup(() => stopPopup(stop));
  }
  bajsStations = bajsItems.map(makeBajsStation);
  rebuildPlaces();
  groupStopPlatforms(stops);
  markBusyBusStops();

  updateStationMarkers();
  map.on('zoomend', () => {
    updateStationMarkers();
    showDepartures({ immediate: true });
  });
  map.on('moveend', () => showDepartures());
  for (const kind of ['bus', 'tram', 'train', 'bajs']) {
    if (!hiddenLayers.has(kind)) layers[kind].addTo(map);
  }
  keepDrawingOrder();
  showBikeCounts();

  if (!window.__ARTIFACT__) {
    refreshBajsStations();
    liveBajsStatus().catch(() => {});
    setInterval(() => {
      if (!document.hidden) liveBajsStatus({ force: true }).catch(() => {});
    }, BAJS_STATUS_MAX_AGE);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(departuresTimer);
        departuresAbort?.abort();
        return;
      }
      if (!bajsStatus || Date.now() - bajsStatus.loaded >= BAJS_STATUS_MAX_AGE) {
        liveBajsStatus({ force: true }).catch(() => {});
      }
      if (map.getZoom() >= ZOOM_STOP_PILLS) showDepartures({ immediate: true });
    });
  }
}

function bajsFingerprint(list) {
  return list
    .map((s) => `${s.stationId}|${s.name}|${s.lat}|${s.lon}|${s.capacity ?? ''}|${s.url || ''}`)
    .sort()
    .join('\n');
}

// Refresh the Bajs station list from GBFS so new or relocated stations appear without rebuilding data/.
async function refreshBajsStations() {
  try {
    const response = await fetch(BAJS_INFO_URL);
    if (!response.ok) return;
    const data = await response.json();
    const raw = data?.data?.stations;
    if (!Array.isArray(raw) || !raw.length) return;
    const fresh = raw
      .filter((s) => s.station_id && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)))
      .map((s) => ({
        stationId: String(s.station_id),
        name: s.name || '',
        number: s.short_name || '',
        lat: Number(Number(s.lat).toFixed(6)),
        lon: Number(Number(s.lon).toFixed(6)),
        capacity: s.capacity ?? null,
        url: s.rental_uris?.web || '',
      }));
    if (!fresh.length || bajsFingerprint(fresh) === bajsFingerprint(bajsStations)) return;
    for (const old of bajsStations) layers.bajs.removeLayer(old.marker);
    bajsStations = fresh.map(makeBajsStation);
    rebuildPlaces();
    shownTier = '';
    updateStationMarkers();
    showBikeCounts();
  } catch {
    // Keep the static fallback list from data/bajs.json.
  }
}

function markBusyBusStops() {
  const busLeads = stops.filter((stop) => stop.kind === 'bus' && stop.lead === stop);
  for (const lead of busLeads) lead.totalDepartures = lead.platforms.reduce((sum, p) => sum + (p.departures || 0), 0);
  busLeads.sort((a, b) => b.totalDepartures - a.totalDepartures);
  busLeads.slice(0, Math.ceil(busLeads.length * BUSY_BUS_SHARE)).forEach((lead) => { lead.busy = true; });
}

function shownAt(place, zoom) {
  if (place.kind === 'bajs' || place.kind === 'train' || zoom >= ZOOM_ALL_STOPS) return true;
  if (place.lead !== place) return false;
  return place.kind === 'tram' ? zoom >= ZOOM_TRAMS : zoom >= ZOOM_BUSY_BUSES && place.busy;
}

let shownTier = '';

function updateStationMarkers() {
  const zoom = map.getZoom();
  const size = MARKER_SIZES.find(([fromZoom]) => zoom >= fromZoom)[1];
  const pills = zoom >= ZOOM_PILLS;
  const tier = [size, pills, zoom >= ZOOM_STOP_PILLS, zoom >= ZOOM_ALL_STOPS, zoom >= ZOOM_BUSY_BUSES, zoom >= ZOOM_TRAMS].join();
  if (tier === shownTier) return;
  shownTier = tier;
  for (const place of places) {
    const group = layers[place.kind];
    const shown = shownAt(place, zoom);
    if (shown && !group.hasLayer(place.marker)) group.addLayer(place.marker);
    else if (!shown && group.hasLayer(place.marker)) group.removeLayer(place.marker);
    place.marker.options.pill = place.kind === 'bajs' ? pills : zoom >= ZOOM_STOP_PILLS && place.kind !== 'train';
    place.marker.setRadius(size / 2);
  }
  keepDrawingOrder();
}

// Markers drawn later cover earlier ones: buses at the bottom, Bajs stations on top.
function keepDrawingOrder() {
  for (const kind of ['tram', 'train', 'bajs']) layers[kind].eachLayer((marker) => marker.bringToFront());
}

// Bajs stations are pins like in the Bajs app: a blue circle pinched to a short point at the
// station, with the live number of free bikes inside. Grey without bikes or when not renting.
const PIN = { radius: 15, point: 7, ring: 3, font: '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' };
const ZOOM_PILLS = 15; // from this zoom Bajs stations are pins
const measureContext = document.createElement('canvas').getContext('2d');

function bikesAt(station) {
  return pinBikeState(bajsStatus?.stations.get(station.stationId));
}

// Tram and bus stops show their next departure from ZOOM_STOP_PILLS: a pill with the line
// and the minutes until it leaves (live from our MOTIS server), pinched to a point at the stop.
const STOP_PILL = {
  height: 30,
  point: 7,
  ring: 3,
  corner: 9,
  padding: 9,
  gap: 5,
  line: '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  minutes: '400 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
};
const DEPARTURES_MAX_AGE = 30000;
const STOP_TIMES_TTL = 25000;
const STOP_TIMES_CONCURRENCY = 6;
const ZOOM_STOP_PILLS = 18; // closer in, the pills of a stop's platforms would overlap

function liveMinutes(departureMs) {
  return Math.round((departureMs - Date.now()) / 60000);
}

// The pill's width and height in px (the point adds STOP_PILL.point below it).
function stopPillSize(next) {
  measureContext.font = STOP_PILL.line;
  const line = measureContext.measureText(next.line).width;
  measureContext.font = STOP_PILL.minutes;
  const minutes = measureContext.measureText(minutesText(liveMinutes(next.departureMs))).width;
  return { width: STOP_PILL.padding * 2 + line + STOP_PILL.gap + minutes, height: STOP_PILL.height };
}

function drawRoundRect(ctx, x, y, w, h, r) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

const stopTimesCache = new Map(); // motisId -> { fetchedAt, stopTimes }
let departuresTimer = null;
let departuresDebounce = null;
let departuresAbort = null;

async function runWithConcurrency(items, limit, worker) {
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      await worker(items[current]);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, next);
  await Promise.all(runners);
}

async function lookupStopsByCoords(targetStops, bounds, signal) {
  if (!targetStops.length) return;
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  let found;
  try {
    const response = await fetch(`${MOTIS}/api/v1/map/stops?min=${sw.lat},${sw.lng}&max=${ne.lat},${ne.lng}`, { signal });
    if (!response.ok) return; // transient error: leave motisId undefined so it retries later
    found = await response.json();
    if (!Array.isArray(found)) return;
  } catch {
    return;
  }
  for (const stop of targetStops) {
    const matches = found
      .filter((f) => f.modes?.some((mode) => matchesStopKind(mode, stop.kind)))
      .map((f) => ({ f, meters: stop.latlng.distanceTo([f.lat, f.lon]) }))
      .filter(({ meters }) => meters < 30)
      .sort((a, b) => {
        const aName = a.f.name === stop.name ? 0 : 1;
        const bName = b.f.name === stop.name ? 0 : 1;
        return aName !== bName ? aName - bName : a.meters - b.meters;
      });
    stop.motisId = matches[0] ? matches[0].f.stopId : null;
    stop.motisIdDirect = false;
  }
}

async function resolveMotisIds(targetStops, bounds, signal) {
  const needsLookup = [];
  for (const stop of targetStops) {
    if (stop.motisId !== undefined) continue;
    const directId = motisStopIdFor(stop);
    if (directId) {
      stop.motisId = directId;
      stop.motisIdDirect = true;
    } else {
      needsLookup.push(stop);
    }
  }
  if (needsLookup.length) await lookupStopsByCoords(needsLookup, bounds, signal);
}

async function fetchStopTimes(stop, signal) {
  if (!stop.motisId) return null;
  const cached = stopTimesCache.get(stop.motisId);
  if (cached && Date.now() - cached.fetchedAt < STOP_TIMES_TTL) return cached.stopTimes;
  const url = `${MOTIS}/api/v1/stoptimes?stopId=${encodeURIComponent(stop.motisId)}&n=6`;
  const response = await fetch(url, { signal });
  if ((response.status === 400 || response.status === 404) && stop.motisIdDirect) {
    // Direct GTFS id didn't match MOTIS; fall back once to coordinate lookup around this stop.
    stop.motisId = undefined;
    stop.motisIdDirect = false;
    const pad = 0.0005;
    const around = L.latLngBounds([stop.lat - pad, stop.lon - pad], [stop.lat + pad, stop.lon + pad]);
    await lookupStopsByCoords([stop], around, signal);
    if (!stop.motisId) return null;
    return fetchStopTimes(stop, signal);
  }
  if (!response.ok) throw new Error(`stoptimes HTTP ${response.status}`);
  const data = await response.json();
  const stopTimes = Array.isArray(data?.stopTimes) ? data.stopTimes : [];
  stopTimesCache.set(stop.motisId, { fetchedAt: Date.now(), stopTimes });
  return stopTimes;
}

// Puts the next departure on every visible tram and bus stop in view, once zoomed in far enough.
function showDepartures({ immediate = false } = {}) {
  clearTimeout(departuresTimer);
  clearTimeout(departuresDebounce);
  if (window.__ARTIFACT__ || document.hidden || map.getZoom() < ZOOM_STOP_PILLS) {
    departuresAbort?.abort();
    departuresAbort = null;
    return;
  }
  const run = () => { loadDeparturesInView(); };
  if (immediate) run();
  else departuresDebounce = setTimeout(run, 200);
}

async function loadDeparturesInView() {
  clearTimeout(departuresTimer);
  if (window.__ARTIFACT__ || document.hidden || map.getZoom() < ZOOM_STOP_PILLS) return;
  departuresAbort?.abort();
  const controller = new AbortController();
  departuresAbort = controller;
  const { signal } = controller;
  departuresTimer = setTimeout(() => showDepartures({ immediate: true }), DEPARTURES_MAX_AGE);

  const bounds = map.getBounds().pad(0.2);
  const inView = stops.filter((stop) => (
    (stop.kind === 'tram' || stop.kind === 'bus')
    && !hiddenLayers.has(stop.kind)
    && (stop.departures || 0) > 0
    && bounds.contains(stop.latlng)
  ));
  if (!inView.length || inView.length > 150) return;

  await resolveMotisIds(inView, bounds, signal);
  if (signal.aborted) return;

  await runWithConcurrency(inView.filter((stop) => stop.motisId), STOP_TIMES_CONCURRENCY, async (stop) => {
    if (signal.aborted) return;
    try {
      const stopTimes = await fetchStopTimes(stop, signal);
      if (signal.aborted) return;
      const first = parseStopDepartures(stopTimes, stop.kind, { limit: 1 })[0];
      stop.marker.options.next = first || null;
      stop.marker.redraw();
    } catch {
      // Keep the previous pill or plain icon on transient failure.
    }
  });
}

// The pin's circle radius (wider for 3-digit counts) and the distance from its point to the circle's centre, in px.
function pinSize(bikes) {
  measureContext.font = PIN.font;
  const text = bikes === undefined ? 0 : measureContext.measureText(String(bikes)).width;
  const radius = Math.max(PIN.radius, text / 2 + PIN.ring + 5);
  return { radius, reach: radius + PIN.point };
}

// A station marker on the shared canvas: a rounded square for trams, buses and trains
// with the vehicle's icon once it is big enough to read, and a pin/pill when zoomed in.
const StationMarker = L.CircleMarker.extend({
  _pill() {
    if (this.options.pill !== true) return false;
    if (this.options.kind === 'bajs') return true;
    const next = this.options.next;
    return Boolean(next && next.departureMs >= Date.now() - 90000);
  },

  // Half the width and the full height above the station point, in px.
  _extent(bikes) {
    if (this.options.kind !== 'bajs') {
      const { width, height } = stopPillSize(this.options.next);
      return { half: width / 2, top: height + STOP_PILL.point };
    }
    const { radius, reach } = pinSize(bikes);
    return { half: radius, top: reach + radius };
  },

  _updateBounds() {
    if (!this._pill()) return L.CircleMarker.prototype._updateBounds.call(this);
    const { half, top } = this._extent(this.options.bikeState?.count ?? 99);
    const pad = this._clickTolerance() + 4;
    this._pxBounds = L.bounds(this._point.subtract([half + pad, top + pad]), this._point.add([half + pad, pad]));
  },

  _containsPoint(point) {
    if (!this._pill()) return L.CircleMarker.prototype._containsPoint.call(this, point);
    const { half, top } = this._extent(this.options.bikeState?.count);
    const pad = this._clickTolerance();
    return Math.abs(point.x - this._point.x) <= half + pad && point.y >= this._point.y - top - pad && point.y <= this._point.y + pad;
  },

  _drawStopPill(ctx, x, y) {
    const { next, kind } = this.options;
    const { width, height } = stopPillSize(next);
    const left = x - width / 2;
    const bottom = y - STOP_PILL.point;
    const top = bottom - height;
    const half = 7; // half the width of the point where it leaves the pill
    ctx.beginPath();
    drawRoundRect(ctx, left, top, width, height, STOP_PILL.corner);
    ctx.fillStyle = palette.stopPill[kind];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - half, bottom);
    ctx.bezierCurveTo(x - half + 3, bottom, x - 1, bottom + 1, x, y);
    ctx.bezierCurveTo(x + 1, bottom + 1, x + half - 3, bottom, x + half, bottom);
    ctx.lineTo(x + half, bottom - 1);
    ctx.lineTo(x - half, bottom - 1);
    ctx.fill();
    const ring = STOP_PILL.ring;
    ctx.beginPath();
    drawRoundRect(ctx, left + ring, top + ring, width - ring * 2, height - ring * 2, STOP_PILL.corner - ring);
    ctx.fillStyle = palette.stopPill.bg;
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const cy = top + height / 2 + 0.5;
    ctx.font = STOP_PILL.line;
    ctx.fillStyle = palette.stopPill.ink;
    ctx.fillText(next.line, left + STOP_PILL.padding, cy);
    const lineWidth = ctx.measureText(next.line).width;
    ctx.font = STOP_PILL.minutes;
    ctx.fillStyle = palette.stopPill.muted;
    ctx.fillText(minutesText(liveMinutes(next.departureMs)), left + STOP_PILL.padding + lineWidth + STOP_PILL.gap, cy);
  },

  _drawPill(ctx, x, y) {
    if (this.options.kind !== 'bajs') return this._drawStopPill(ctx, x, y);
    const bikeState = this.options.bikeState || { count: undefined, empty: false };
    const { count: bikes, empty } = bikeState;
    const { radius, reach } = pinSize(bikes);
    const cy = y - reach;
    const side = (40 * Math.PI) / 180; // where the pinched sides leave the circle, from straight down
    const joinX = radius * Math.sin(side);
    const joinY = cy + radius * Math.cos(side);
    const pinch = cy + radius + 0.5; // the sides curve in towards the middle above the point
    const along = 5; // the sides leave the circle along its tangent, so it keeps its full size
    const tx = along * Math.cos(side);
    const ty = along * Math.sin(side);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 1, pinch, x - joinX + tx, joinY + ty, x - joinX, joinY);
    ctx.arc(x, cy, radius, Math.PI / 2 + side, Math.PI * 2.5 - side);
    ctx.bezierCurveTo(x + joinX - tx, joinY + ty, x + 1, pinch, x, y);
    ctx.fillStyle = empty ? palette.walk.fill : palette.bajs.fill;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, cy, radius - PIN.ring, 0, Math.PI * 2);
    ctx.fillStyle = empty ? palette.pin.emptyBg : palette.pin.bg;
    ctx.fill();
    if (bikes !== undefined) {
      ctx.font = PIN.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = empty ? palette.pin.emptyInk : palette.pin.ink;
      ctx.fillText(String(bikes), x, cy + 0.5);
    }
  },

  _updatePath() {
    const renderer = this._renderer;
    if (!renderer._drawing || this._empty()) return;
    const ctx = renderer._ctx;
    const { x, y } = this._point;
    const r = this._radius;
    const { kind } = this.options;
    ctx.save();
    ctx.globalAlpha = 1;
    if (this._pill()) {
      this._drawPill(ctx, x, y);
      ctx.restore();
      return;
    }
    ctx.fillStyle = palette[kind].fill;
    ctx.beginPath();
    if (kind === 'bajs') ctx.arc(x, y, r, 0, Math.PI * 2);
    else drawRoundRect(ctx, x - r, y - r, r * 2, r * 2, r * 0.55);
    ctx.fill();
    if (r * 2 >= MIN_ICON_SIZE && kind !== 'bajs') {
      const scale = (r * 1.45) / 24;
      ctx.translate(x - 12 * scale, y - 12 * scale);
      ctx.scale(scale, scale);
      ctx.strokeStyle = palette[kind].ink;
      ctx.lineWidth = Math.max(2.2, 1.2 / scale); // at least 1.2 px on screen in small markers
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(MARKER_ICONS[kind]);
    }
    ctx.restore();
  },
});

// Popups ---------------------------------------------------------------------

// Zoomed out, a stop's marker stands for all its platforms, so its popup lists them all.
function stopPopup(stop) {
  const platforms = map.getZoom() < ZOOM_ALL_STOPS && stop.platforms ? stop.platforms : [stop];
  const liveBlock = window.__ARTIFACT__ ? '' : `<div class="live-departures" data-stop-id="${stop.id}"></div>`;
  return `<div class="popup">
    <h3>${esc(stop.name)}</h3>
    <div class="sub">${KIND_LABEL[stop.kind]}</div>
    ${liveBlock}
    ${directionList(stop.kind, platforms)}
    <h4>Nearest Bajs stations</h4>
    ${placeList(nearest(stop.latlng, bajsStations, NEARBY_BAJS))}
    ${routeActions(stop.name, stop.latlng)}
  </div>`;
}

function bajsPopup(station) {
  const appLink = /^https:\/\//.test(station.url)
    ? `<a class="app-link" href="${esc(station.url)}" target="_blank" rel="noopener">Open in nextbike app →</a>`
    : '';
  return `<div class="popup">
    <h3>${esc(station.name)}</h3>
    <div class="sub">Bajs station ${esc(station.number)} · ${station.capacity ?? '?'} docks</div>
    <div class="live-bikes" data-station="${esc(station.stationId)}">${esc(bikesText(bajsStatus?.stations.get(station.stationId)) || 'Checking bikes…')}</div>
    <h4>Nearest stops</h4>
    ${placeList(nearestStops(station.latlng))}
    ${appLink}
    ${routeActions(station.name, station.latlng)}
  </div>`;
}

function myLocationPopup(latlng) {
  return `<div class="popup">
    <h3>You are here</h3>
    <h4>Nearest Bajs stations</h4>
    ${placeList(nearest(latlng, bajsStations, NEARBY_BAJS))}
    <h4>Nearest stops</h4>
    ${placeList(nearestStops(latlng))}
  </div>`;
}

function placeList(hits) {
  const items = hits.map(({ place, meters }) => `
    <li><button type="button" data-place="${place.id}">
      <span><span class="dot kind-${place.kind}"></span>${esc(place.name)}${shortLines(place)}</span>
      <span class="dist ${distanceClass(meters)}">${formatDistance(meters)}</span>
    </button></li>`);
  return `<ul>${items.join('')}</ul>`;
}

// Where departures from these platforms go, each destination with the lines that go there.
function directionList(kind, platforms) {
  const tram = new Set(platforms.flatMap((p) => p.tram));
  const bus = new Set(platforms.flatMap((p) => p.bus));
  const destinations = new Map();
  for (const { to, lines } of platforms.flatMap((p) => p.directions || [])) {
    destinations.set(to, new Set([...(destinations.get(to) || []), ...lines]));
  }
  if (kind === 'train') {
    return destinations.size ? `<div class="towards">Trains to ${esc([...destinations.keys()].join(', '))}</div>` : '';
  }
  if (!destinations.size) return `${lineBadges([...tram], [...bus])}<div class="muted">Trips end here</div>`;
  const rows = [...destinations].map(([to, lines]) => {
    const sorted = [...lines].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return `
    <li><span class="to">→ ${esc(to)}</span>
      <span>${lineBadges(sorted.filter((line) => tram.has(line)), sorted.filter((line) => !tram.has(line)))}</span></li>`;
  });
  return `<ul class="directions">${rows.join('')}</ul>`;
}

function lineBadges(tram, bus) {
  return [...tram.map((line) => badge(line, 'tram')), ...bus.map((line) => badge(line, 'bus'))].join('');
}

function badge(text, kind) {
  return `<span class="badge kind-${kind}">${esc(text)}</span>`;
}

function shortLines(place) {
  const lines = [...(place.tram || []), ...(place.bus || [])];
  const towards = place.kind === 'train' ? [] : (place.directions || []).map((d) => d.to);
  const parts = [
    lines.length ? `(${lines.join(', ')})` : '',
    towards.length ? `→ ${towards.slice(0, 2).join(', ')}${towards.length > 2 ? '…' : ''}` : '',
  ].filter(Boolean);
  return parts.length ? ` <small>${esc(parts.join(' '))}</small>` : '';
}

function legend(kind, label) {
  return `<span class="dot kind-${kind}"></span>${label}`;
}

function formatLiveDepTime(departureMs) {
  const minutes = liveMinutes(departureMs);
  if (minutes <= 60) return minutesText(minutes);
  return clockFormat.format(new Date(departureMs));
}

function formatLiveDelay(delayMinutes) {
  if (!delayMinutes) return '';
  if (delayMinutes > 0) return ` <span class="late">+${delayMinutes}'</span>`;
  return ` <span class="early">${delayMinutes}'</span>`;
}

async function loadPopupDepartures(container, stop, signal) {
  if (!stop) {
    container.remove();
    return;
  }
  const platforms = stop.kind === 'train' || map.getZoom() >= ZOOM_ALL_STOPS || !stop.platforms?.length
    ? [stop]
    : [...stop.platforms]
      .filter((p) => (p.departures || 0) > 0)
      .sort((a, b) => (b.departures || 0) - (a.departures || 0))
      .slice(0, 6);
  if (!platforms.length) {
    container.remove();
    return;
  }
  container.innerHTML = '<div class="muted">Checking departures…</div>';

  const pad = 0.004;
  const lats = platforms.map((p) => p.lat);
  const lons = platforms.map((p) => p.lon);
  const bounds = L.latLngBounds(
    [Math.min(...lats) - pad, Math.min(...lons) - pad],
    [Math.max(...lats) + pad, Math.max(...lons) + pad],
  );
  await resolveMotisIds(platforms, bounds, signal);
  if (signal.aborted) return;

  const settled = await Promise.allSettled(
    platforms.filter((p) => p.motisId).map(async (p) => {
      const stopTimes = await fetchStopTimes(p, signal);
      return parseStopDepartures(stopTimes, p.kind, { limit: 6 });
    }),
  );
  if (signal.aborted) return;

  const seen = new Set();
  const merged = [];
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const dep of result.value) {
      const key = `${dep.line}|${dep.headsign}|${dep.departureMs}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(dep);
    }
  }
  merged.sort((a, b) => a.departureMs - b.departureMs);
  const top = merged.slice(0, 5);
  if (!top.length) {
    container.remove();
    return;
  }
  const rows = top.map((dep) => `
    <li>
      ${badge(dep.line, stop.kind)}
      <span class="live-dep-headsign">${dep.headsign ? `→ ${esc(dep.headsign)}` : ''}</span>
      <span class="live-dep-time">${formatLiveDepTime(dep.departureMs)}${formatLiveDelay(dep.delayMinutes)}</span>
    </li>`).join('');
  container.innerHTML = `<h4>Next departures</h4><ul class="live-dep-list">${rows}</ul>`;
}

// Tapping a place in a popup list jumps to that place and opens its popup.
// Popups also load live Bajs counts and live stop departures.
map.on('popupopen', (e) => {
  const element = e.popup.getElement();
  const controller = new AbortController();
  e.popup.once('remove', () => controller.abort());

  for (const button of element.querySelectorAll('[data-place]')) {
    button.addEventListener('click', () => showPlace(places[button.dataset.place]));
  }
  const live = element.querySelector('.live-bikes');
  if (live) {
    liveBajsStatus()
      .then((stations) => {
        if (!controller.signal.aborted) live.textContent = bikesText(stations.get(live.dataset.station)) || 'No live bike count';
      })
      .catch(() => live.remove());
  }
  const liveDeps = element.querySelector('.live-departures');
  if (liveDeps && !window.__ARTIFACT__) {
    loadPopupDepartures(liveDeps, places[Number(liveDeps.dataset.stopId)], controller.signal).catch(() => liveDeps.remove());
  }
});

function showPlace(place) {
  if (!place) return;
  map.setView(place.latlng, Math.max(map.getZoom(), ZOOM_ALL_STOPS));
  const content = place.kind === 'bajs' ? bajsPopup(place) : stopPopup(place);
  L.popup().setLatLng(place.latlng).setContent(content).openOn(map);
}

// My location ----------------------------------------------------------------

let myMarker = null;
let myAccuracy = null;

map.on('locationfound', (e) => {
  if (!myMarker) {
    myAccuracy = L.circle(e.latlng, { pane: 'me', interactive: false, radius: e.accuracy, weight: 1, color: ME_COLOR, fillOpacity: 0.08 }).addTo(map);
    myMarker = L.circleMarker(e.latlng, { pane: 'me', interactive: false, radius: 8, color: '#fff', weight: 3, fillColor: ME_COLOR, fillOpacity: 1 }).addTo(map);
  }
  myAccuracy.setLatLng(e.latlng).setRadius(e.accuracy);
  myMarker.setLatLng(e.latlng).bindPopup(myLocationPopup(e.latlng)).openPopup();
});

map.on('locationerror', (e) => showNotice(`Location unavailable: ${e.message}`));

// Live Bajs bikes -------------------------------------------------------------

// Station id -> GBFS station status; reloaded when older than a minute (or when forced).
function liveBajsStatus({ force = false } = {}) {
  if (!force && bajsStatus && Date.now() - bajsStatus.loaded < BAJS_STATUS_MAX_AGE) {
    return Promise.resolve(bajsStatus.stations);
  }
  bajsStatusRequest ??= fetch(BAJS_STATUS_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Bajs status: HTTP ${response.status}`);
      return response.json();
    })
    .then((data) => {
      bajsStatus = { loaded: Date.now(), stations: new Map(data.data.stations.map((s) => [s.station_id, s])) };
      showBikeCounts();
      return bajsStatus.stations;
    })
    .finally(() => { bajsStatusRequest = null; });
  return bajsStatusRequest;
}

// Puts the live number of free bikes on every Bajs marker.
function showBikeCounts() {
  for (const station of bajsStations) {
    if (!station.marker) continue;
    station.marker.options.bikeState = bikesAt(station);
    station.marker.redraw();
  }
}

// Helpers --------------------------------------------------------------------

function nearest(latlng, candidates, count) {
  return candidates
    .map((place) => ({ place, meters: latlng.distanceTo(place.latlng) }))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, count);
}

// GTFS has one stop per platform, so keep only the closest platform of each named stop
// and direction (the platforms across the street go the other way).
function nearestStops(latlng) {
  const seen = new Set();
  return nearest(latlng, stops, stops.length)
    .filter(({ place }) => {
      const key = `${place.kind}|${place.name}|${(place.directions || []).map((d) => d.to).join()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, NEARBY_STOPS);
}

function readSetting(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing can block storage; settings just won't be remembered.
  }
}
