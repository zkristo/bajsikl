// Shared configuration and pure helpers for app.js, route.js and Node unit tests.
// Classic script so both index.html and tools/build_artifact.py load it without bundling.

const MOTIS = 'https://api.transitous.org';
const BAJS_PROVIDER = 'hr-bajs';
const BAJS_STATUS_URL = 'https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_hd/en/station_status.json';
const BAJS_INFO_URL = 'https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_hd/en/station_information.json';
const BAJS_RIDES = ''; // disabled while using Transitous; set to https://bajsikl.duckdns.org/rides when self-hosting
const BAJS_STATUS_MAX_AGE = 60000;
const BAJS_SAME_STATION_METERS = 30;
const BAJS_SKIP_TOLERANCE_METERS = 150;
const BAJS_MAX_WALK_METERS = 1000;
const BAJS_MAX_RIDE_BEELINE_METERS = 10000;
const BAJS_FUTURE_THRESHOLD_MS = 15 * 60 * 1000;
const SAME_STOP_METERS = 400;
const NEAR_METERS = 250;
const MID_METERS = 500;

const TRAIN_MODES = new Set(['RAIL', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'LONG_DISTANCE', 'SUBURBAN', 'TRAIN']);

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function beelineMeters(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`;
}

function distanceClass(meters) {
  if (meters <= NEAR_METERS) return 'near';
  if (meters <= MID_METERS) return 'mid';
  return 'far';
}

function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

function minutesText(minutes) {
  if (!Number.isFinite(minutes)) return '';
  return minutes <= 0 ? 'now' : `${minutes}'`;
}

// Google encoded polyline; MOTIS v6 uses precision 6.
function decodePolyline(encoded, precision) {
  if (!encoded) return [];
  const factor = 10 ** precision;
  const points = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    for (const axis of ['lat', 'lon']) {
      let result = 0;
      let shift = 0;
      let byte;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 'lat') lat += delta;
      else lon += delta;
    }
    points.push([lat / factor, lon / factor]);
  }
  return points;
}

// GTFS has one stop per platform. Platforms with the same name and kind close together
// are one stop: zoomed out, its first platform (the lead) stands for all of them.
function groupStopPlatforms(stops, maxMeters = SAME_STOP_METERS) {
  const groupsByKey = new Map();
  for (const stop of stops) {
    const key = `${stop.kind}|${stop.name}`;
    let leads = groupsByKey.get(key);
    if (!leads) {
      leads = [];
      groupsByKey.set(key, leads);
    }
    const lead = leads.find((cand) => beelineMeters(cand.lat, cand.lon, stop.lat, stop.lon) < maxMeters);
    if (lead) {
      stop.lead = lead;
      lead.platforms.push(stop);
    } else {
      stop.lead = stop;
      stop.platforms = [stop];
      leads.push(stop);
    }
  }
  return stops;
}

// Visual state for a Bajs pin: unknown/offline stays blue without a count; non-renting or 0 is grey.
function pinBikeState(status) {
  if (!status) return { count: undefined, empty: false };
  if (!status.is_renting) return { count: 0, empty: true };
  return { count: status.num_bikes_available, empty: !(status.num_bikes_available > 0) };
}

function bikesText(status) {
  if (!status) return '';
  if (!status.is_renting) return 'Not renting right now';
  const bikes = status.num_bikes_available;
  return `${bikes} ${bikes === 1 ? 'bike' : 'bikes'} available now`;
}

function motisStopIdFor(stop, base = MOTIS) {
  if (!stop?.stopId || base.includes('transitous.org')) return undefined;
  return `${stop.kind === 'train' ? 'hzpp' : 'zet'}_${stop.stopId}`;
}

function matchesStopKind(motisMode, kind) {
  if (kind === 'tram') return motisMode === 'TRAM';
  if (kind === 'bus') return motisMode === 'BUS' || motisMode === 'COACH';
  if (kind === 'train') return TRAIN_MODES.has(motisMode);
  return false;
}

function parseStopDepartures(stopTimes, kind, { limit = 5, nowMs = Date.now() } = {}) {
  const results = [];
  for (const t of stopTimes || []) {
    if (!matchesStopKind(t.mode, kind)) continue;
    const rawDep = t.place?.departure;
    if (!rawDep) continue;
    const departureMs = Date.parse(rawDep);
    if (!Number.isFinite(departureMs) || departureMs < nowMs - 60000) continue;
    const rawSched = t.place?.scheduledDeparture;
    const scheduledMs = rawSched ? Date.parse(rawSched) : departureMs;
    const delayMinutes = t.realTime && Number.isFinite(scheduledMs)
      ? Math.round((departureMs - scheduledMs) / 60000)
      : null;
    results.push({
      line: t.routeShortName || t.routeLongName || '',
      headsign: t.headsign || '',
      departureMs,
      delayMinutes,
      realTime: Boolean(t.realTime),
      mode: t.mode,
    });
  }
  results.sort((a, b) => a.departureMs - b.departureMs);
  return results.slice(0, limit);
}

// Usable Bajs stations within walking distance of a point, nearest first, as { station, meters }.
function nearbyBajsStations(point, stations, usable, live, maxMeters = BAJS_MAX_WALK_METERS) {
  return stations
    .map((station) => ({ station, meters: beelineMeters(point.lat, point.lon, station.lat, station.lon) }))
    .filter(({ station, meters }) => meters < maxMeters && usable(live?.get(station.stationId)))
    .sort((a, b) => a.meters - b.meters);
}

// True when a trip picks up or drops off a bike at a station although a closer one (beyond
// toleranceMeters) has a bike (pick-up) or accepts returns (drop-off) for that walk.
function skipsCloserBajs(it, from, to, live, stations, options = {}) {
  const {
    bestStart = null,
    bestEnd = null,
    toleranceMeters = BAJS_SKIP_TOLERANCE_METERS,
    sameStationMeters = BAJS_SAME_STATION_METERS,
    ignoreCounts = false,
  } = options;
  if (!live && !ignoreCounts) return false;
  if (!it?.legs?.length) return false;
  const startUsable = (s) => (ignoreCounts ? (!s || s.is_renting) : Boolean(s && s.is_renting && s.num_bikes_available > 0));
  const endUsable = (s) => (ignoreCounts ? (!s || s.is_returning) : Boolean(s && s.is_returning));
  const sameStation = (place, station) => beelineMeters(place.lat, place.lon, station.lat, station.lon) < sameStationMeters;

  return it.legs.some((leg, i) => {
    if (leg.mode !== 'RENTAL') return false;
    const before = it.legs[i - 1];
    const after = it.legs[i + 1];
    const walksFrom = i === 0 ? from : (before?.mode === 'WALK' ? before.from : null);
    const walksTo = i === it.legs.length - 1 ? to : (after?.mode === 'WALK' ? after.to : null);

    if (walksFrom) {
      const atOrigin = i === 0 || (i === 1 && it.legs[0]?.mode === 'WALK');
      if (!(atOrigin && bestStart && sameStation(leg.from, bestStart))) {
        const closerStart = nearbyBajsStations(walksFrom, stations, startUsable, live)[0];
        if (closerStart && !sameStation(leg.from, closerStart.station)) {
          const pickedMeters = beelineMeters(walksFrom.lat, walksFrom.lon, leg.from.lat, leg.from.lon);
          if (pickedMeters - closerStart.meters > toleranceMeters) return true;
        }
      }
    }

    if (walksTo) {
      const atDest = i === it.legs.length - 1 || (i === it.legs.length - 2 && it.legs[i + 1]?.mode === 'WALK');
      if (!(atDest && bestEnd && sameStation(leg.to, bestEnd))) {
        const closerEnd = nearbyBajsStations(walksTo, stations, endUsable, live)[0];
        if (closerEnd && !sameStation(leg.to, closerEnd.station)) {
          const pickedMeters = beelineMeters(walksTo.lat, walksTo.lon, leg.to.lat, leg.to.lon);
          if (pickedMeters - closerEnd.meters > toleranceMeters) return true;
        }
      }
    }

    return false;
  });
}

// Adds our Bajs trip unless walking is as quick, and drops MOTIS's Bajs trips that it
// replaces: those that skip a closer station beyond tolerance, those without public
// transport when ours rides the cycle-friendly way from the table, and any no quicker than ours.
function withOwnBajs(found, bajs, from, to, live, stations, options = {}) {
  const usable = found.filter((it) => !skipsCloserBajs(it, from, to, live, stations, options));
  if (!bajs) return usable;
  const walk = usable.find((it) => it.legs.length === 1 && it.legs[0].mode === 'WALK');
  if (walk && walk.duration <= bajs.duration) return usable;
  const usesBajs = (it) => it.legs.some((leg) => leg.mode === 'RENTAL');
  const usesTransit = (it) => it.legs.some((leg) => leg.mode !== 'RENTAL' && leg.mode !== 'WALK');
  const replaced = (it) => usesBajs(it) && ((bajs.fromTable && !usesTransit(it)) || it.duration >= bajs.duration);
  return [bajs, ...usable.filter((it) => !replaced(it))];
}

// MOTIS may return the same direct trip twice; sort by arrival time (or latest departure for arriveBy).
function uniqueByArrival(list, { arriveBy = false } = {}) {
  const seen = new Set();
  return list
    .filter((it) => {
      const key = it.legs.map((leg) => `${leg.mode}:${leg.routeShortName || ''}:${leg.startTime}`).join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      if (arriveBy) {
        const diff = new Date(b.startTime) - new Date(a.startTime);
        return diff !== 0 ? diff : a.duration - b.duration;
      }
      return new Date(a.endTime) - new Date(b.endTime);
    });
}

// The same way there (modes, lines and stops), whatever the time.
function routeKey(it) {
  return it.legs.map((leg) => `${leg.mode}:${leg.routeShortName || ''}:${leg.from.name}>${leg.to.name}`).join('|');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MOTIS,
    BAJS_PROVIDER,
    BAJS_STATUS_URL,
    BAJS_INFO_URL,
    BAJS_RIDES,
    BAJS_STATUS_MAX_AGE,
    BAJS_SAME_STATION_METERS,
    BAJS_SKIP_TOLERANCE_METERS,
    BAJS_MAX_WALK_METERS,
    BAJS_MAX_RIDE_BEELINE_METERS,
    BAJS_FUTURE_THRESHOLD_MS,
    SAME_STOP_METERS,
    NEAR_METERS,
    MID_METERS,
    esc,
    beelineMeters,
    formatDistance,
    distanceClass,
    formatDuration,
    minutesText,
    decodePolyline,
    groupStopPlatforms,
    pinBikeState,
    bikesText,
    motisStopIdFor,
    matchesStopKind,
    parseStopDepartures,
    nearbyBajsStations,
    skipsCloserBajs,
    withOwnBajs,
    uniqueByArrival,
    routeKey,
  };
}
