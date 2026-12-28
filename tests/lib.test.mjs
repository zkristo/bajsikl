import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const lib = require('../lib.js');

test('esc escapes HTML special characters', () => {
  assert.equal(lib.esc('<script>"a"&\'b\'</script>'), '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;');
  assert.equal(lib.esc(null), '');
});

test('formatDistance and distanceClass', () => {
  assert.equal(lib.formatDistance(0), '0 m');
  assert.equal(lib.formatDistance(244), '240 m');
  assert.equal(lib.formatDistance(1234), '1.2 km');
  assert.equal(lib.distanceClass(250), 'near');
  assert.equal(lib.distanceClass(500), 'mid');
  assert.equal(lib.distanceClass(501), 'far');
});

test('formatDuration handles minutes, exact hours, and hours+minutes', () => {
  assert.equal(lib.formatDuration(10), '1 min');
  assert.equal(lib.formatDuration(720), '12 min');
  assert.equal(lib.formatDuration(3600), '1 h');
  assert.equal(lib.formatDuration(4500), '1 h 15 min');
});

test('minutesText guards non-finite values', () => {
  assert.equal(lib.minutesText(-2), 'now');
  assert.equal(lib.minutesText(0), 'now');
  assert.equal(lib.minutesText(5), "5'");
  assert.equal(lib.minutesText(Number.NaN), '');
  assert.equal(lib.minutesText(undefined), '');
});

test('decodePolyline supports precision 5, precision 6, and empty strings', () => {
  assert.deepEqual(lib.decodePolyline('', 5), []);
  // Standard Google polyline example
  const pts5 = lib.decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
  assert.equal(pts5.length, 3);
  assert.ok(Math.abs(pts5[0][0] - 38.5) < 1e-5);
  assert.ok(Math.abs(pts5[0][1] - -120.2) < 1e-5);
  assert.ok(Math.abs(pts5[2][0] - 43.252) < 1e-5);
  assert.ok(Math.abs(pts5[2][1] - -126.453) < 1e-5);

  const pts6 = lib.decodePolyline('_p~iF~ps|U', 6);
  assert.ok(Math.abs(pts6[0][0] - 3.85) < 1e-6);
  assert.ok(Math.abs(pts6[0][1] - -12.02) < 1e-6);
});

test('groupStopPlatforms merges interleaved platforms close to an earlier lead', () => {
  const stops = [
    { kind: 'bus', name: 'Centar', lat: 45.8130, lon: 15.9770 }, // group A lead
    { kind: 'bus', name: 'Centar', lat: 45.8230, lon: 15.9770 }, // group B lead (>1 km north)
    { kind: 'bus', name: 'Centar', lat: 45.8135, lon: 15.9772 }, // belongs to group A
  ];
  lib.groupStopPlatforms(stops, 400);
  assert.equal(stops[0].lead, stops[0]);
  assert.equal(stops[1].lead, stops[1]);
  assert.equal(stops[2].lead, stops[0]);
  assert.deepEqual(stops[0].platforms, [stops[0], stops[2]]);
  assert.deepEqual(stops[1].platforms, [stops[1]]);
});

test('pinBikeState and bikesText distinguish offline, non-renting, empty, and available', () => {
  assert.deepEqual(lib.pinBikeState(undefined), { count: undefined, empty: false });
  assert.deepEqual(lib.pinBikeState({ is_renting: false, num_bikes_available: 4 }), { count: 0, empty: true });
  assert.deepEqual(lib.pinBikeState({ is_renting: true, num_bikes_available: 0 }), { count: 0, empty: true });
  assert.deepEqual(lib.pinBikeState({ is_renting: true, num_bikes_available: 3 }), { count: 3, empty: false });

  assert.equal(lib.bikesText(undefined), '');
  assert.equal(lib.bikesText({ is_renting: false, num_bikes_available: 2 }), 'Not renting right now');
  assert.equal(lib.bikesText({ is_renting: true, num_bikes_available: 1 }), '1 bike available now');
  assert.equal(lib.bikesText({ is_renting: true, num_bikes_available: 5 }), '5 bikes available now');
});

test('motisStopIdFor skips Transitous and builds prefixed IDs for self-hosted MOTIS', () => {
  assert.equal(lib.motisStopIdFor({ kind: 'tram', stopId: '101' }), undefined);
  assert.equal(lib.motisStopIdFor({ kind: 'tram', stopId: '101' }, 'https://bajsikl.duckdns.org'), 'zet_101');
  assert.equal(lib.motisStopIdFor({ kind: 'bus', stopId: '202' }, 'https://bajsikl.duckdns.org'), 'zet_202');
  assert.equal(lib.motisStopIdFor({ kind: 'train', stopId: '74101' }, 'https://bajsikl.duckdns.org'), 'hzpp_74101');
  assert.equal(lib.motisStopIdFor({ kind: 'tram' }, 'https://bajsikl.duckdns.org'), undefined);
});

test('parseStopDepartures handles tram/bus/train modes, delays, and skips missing/past departures', () => {
  const nowMs = Date.parse('2026-12-27T12:00:00Z');
  const stopTimes = [
    { mode: 'TRAM', routeShortName: '12', headsign: 'Dubrava', realTime: true, place: { departure: '2026-12-27T12:05:00Z', scheduledDeparture: '2026-12-27T12:03:00Z' } },
    { mode: 'TRAM', routeShortName: '11', headsign: 'Terminus', realTime: false, place: {} }, // arrival only
    { mode: 'TRAM', routeShortName: '6', headsign: 'Old', realTime: false, place: { departure: '2026-12-27T11:55:00Z' } }, // past
    { mode: 'BUS', routeShortName: '109', headsign: 'Črnomerec', realTime: false, place: { departure: '2026-12-27T12:02:00Z' } },
  ];
  const trams = lib.parseStopDepartures(stopTimes, 'tram', { limit: 5, nowMs });
  assert.equal(trams.length, 1);
  assert.equal(trams[0].line, '12');
  assert.equal(trams[0].delayMinutes, 2);

  const trains = lib.parseStopDepartures([
    { mode: 'REGIONAL_RAIL', routeShortName: '8023', headsign: 'Savski Marof', realTime: true, place: { departure: '2026-12-27T12:10:00Z', scheduledDeparture: '2026-12-27T12:10:00Z' } },
    { mode: 'RAIL', routeShortName: '201', headsign: 'Split', realTime: false, place: { departure: '2026-12-27T12:04:00Z' } },
  ], 'train', { limit: 5, nowMs });
  assert.deepEqual(trains.map((t) => t.line), ['201', '8023']);
});

test('skipsCloserBajs applies tolerance, honours bestStart/bestEnd, checks terminal legs, and supports ignoreCounts', () => {
  const from = { lat: 45.8100, lon: 15.9700 };
  const to = { lat: 45.8200, lon: 15.9800 };
  const sNear = { stationId: 'A', name: 'A', lat: 45.8105, lon: 15.9700 }; // ~56 m from origin
  const sMid = { stationId: 'B', name: 'B', lat: 45.8115, lon: 15.9700 }; // ~167 m (~111 m farther, within 150 m tolerance)
  const sFar = { stationId: 'C', name: 'C', lat: 45.8140, lon: 15.9700 }; // ~445 m (~389 m farther, beyond tolerance)
  const eNear = { stationId: 'D', name: 'D', lat: 45.8198, lon: 15.9800 };
  const eFar = { stationId: 'E', name: 'E', lat: 45.8165, lon: 15.9800 };
  const stations = [sNear, sMid, sFar, eNear, eFar];
  const live = new Map([
    ['A', { is_renting: true, is_returning: true, num_bikes_available: 0 }], // empty now
    ['B', { is_renting: true, is_returning: true, num_bikes_available: 2 }],
    ['C', { is_renting: true, is_returning: true, num_bikes_available: 2 }],
    ['D', { is_renting: true, is_returning: true, num_bikes_available: 2 }],
    ['E', { is_renting: true, is_returning: true, num_bikes_available: 2 }],
  ]);

  // Empty A should be ignored live, so C is ~278 m farther than B -> skipped
  const skipLive = {
    legs: [
      { mode: 'WALK', from, to: sFar },
      { mode: 'RENTAL', from: sFar, to: eNear },
      { mode: 'WALK', from: eNear, to },
    ],
  };
  assert.equal(lib.skipsCloserBajs(skipLive, from, to, live, stations), true);

  // Within tolerance (150 m): B vs A when A has a bike
  live.set('A', { is_renting: true, is_returning: true, num_bikes_available: 3 });
  const withinTol = {
    legs: [
      { mode: 'WALK', from, to: sMid },
      { mode: 'RENTAL', from: sMid, to: eNear },
      { mode: 'WALK', from: eNear, to },
    ],
  };
  assert.equal(lib.skipsCloserBajs(withinTol, from, to, live, stations), false);

  // bestStart explicitly allows C even when farther
  assert.equal(lib.skipsCloserBajs(skipLive, from, to, live, stations, { bestStart: sFar }), false);

  // Terminal RENTAL leg (no trailing WALK) still checks drop-off proximity
  const terminalRental = {
    legs: [
      { mode: 'WALK', from, to: sNear },
      { mode: 'RENTAL', from: sNear, to: eFar },
    ],
  };
  assert.equal(lib.skipsCloserBajs(terminalRental, from, to, live, stations), true);

  // ignoreCounts allows planning with empty A in future mode
  live.set('A', { is_renting: true, is_returning: true, num_bikes_available: 0 });
  const futureUsingA = {
    legs: [
      { mode: 'WALK', from, to: sNear },
      { mode: 'RENTAL', from: sNear, to: eNear },
    ],
  };
  assert.equal(lib.skipsCloserBajs(futureUsingA, from, to, live, stations, { ignoreCounts: true }), false);
});

test('withOwnBajs respects fromTable and faster walking option', () => {
  const from = { lat: 45.81, lon: 15.97 };
  const to = { lat: 45.82, lon: 15.98 };
  const motisRental = {
    duration: 500,
    legs: [{ mode: 'RENTAL', from, to }],
  };
  const motisWalk = {
    duration: 400,
    legs: [{ mode: 'WALK', from, to }],
  };
  const ownFromTable = { duration: 600, fromTable: true, legs: [{ mode: 'RENTAL', from, to }] };
  const ownFromMotis = { duration: 600, fromTable: false, legs: [{ mode: 'RENTAL', from, to }] };

  assert.deepEqual(lib.withOwnBajs([motisRental], ownFromTable, from, to, null, []), [ownFromTable]);
  assert.deepEqual(lib.withOwnBajs([motisRental], ownFromMotis, from, to, null, []), [ownFromMotis, motisRental]);
  assert.deepEqual(lib.withOwnBajs([motisWalk, motisRental], ownFromTable, from, to, null, []), [motisWalk, motisRental]);
});

test('uniqueByArrival deduplicates and sorts by arrival or arriveBy start time', () => {
  const a = { startTime: '2026-12-27T12:00:00Z', endTime: '2026-12-27T12:25:00Z', duration: 1500, legs: [{ mode: 'TRAM', routeShortName: '12', from: { name: 'A' }, to: { name: 'B' }, startTime: '2026-12-27T12:00:00Z' }] };
  const b = { startTime: '2026-12-27T12:05:00Z', endTime: '2026-12-27T12:28:00Z', duration: 1380, legs: [{ mode: 'TRAM', routeShortName: '12', from: { name: 'A' }, to: { name: 'B' }, startTime: '2026-12-27T12:05:00Z' }] };
  const dup = { ...a };

  assert.deepEqual(lib.uniqueByArrival([b, a, dup]), [a, b]);
  assert.deepEqual(lib.uniqueByArrival([a, b, dup], { arriveBy: true }), [b, a]);
  assert.equal(lib.routeKey(a), 'TRAM:12:A>B');
});
