# bajsikl

**Live:** https://zkristo.github.io/bajsikl/

Mobile web map of ZET tram/bus stops, HŽ train stations and Bajs bike stations in Zagreb.
Tap a stop to see its next live departures, where its trams, buses or trains go and the nearest
Bajs stations (and the other way round). A Bajs station shows how many bikes it has right now
(live from the Bajs feed), and the station list itself refreshes live on startup.

Markers: grey rounded squares with a tram or bus icon, red for trains, blue dots for Bajs. From
zoom 15 Bajs stations turn into pins showing the live number of free bikes (grey when empty or not
renting). Zoomed out, each stop has one marker for all its platforms (its popup lists every
direction and merges live departures across its busiest platforms) and only the busiest tenth of
bus stops is shown; from zoom 16 every platform has its own marker, and from zoom 18 tram and bus
stops show a navy/slate pill with their next live departure.

Buttons (bottom right): 🔍 plan a route, light/dark mode (moon/sun), layers (which stations to show +
map style), and my location.

Map styles: **Clean** (default; OpenFreeMap "Liberty" without shop/POI icons, one-way arrows and
road shields), **Light** (OpenFreeMap "Positron") and **Detailed** (standard OpenStreetMap).
Dark mode uses OpenFreeMap "Dark" with matching dark pills and pins; picking a map style switches
back to light mode. Light/dark mode starts from the device setting. Your choices and hidden station
types are remembered on the device.

## Route planning

Tap 🔍 and type a destination in **To**, tap *Route here* on a stop or Bajs station, or long-press
the map: that plans a route to the spot (or to the station, pin or pill under your finger) straight
away. **From** defaults to your location, and you can switch between **Leave now**, **Leave at**
and **Arrive by**. Walk + Bajs + tram/bus/train options are drawn on the map like on Google Maps:
the chosen one in colour, the others in grey, each with its travel time; tap a grey route or its
label to switch. The panel at the bottom shows the chosen route; swipe it up (or tap it) for
step-by-step directions and clickable alternative departures of the same route, down to minimise it
again.

Routes and live departures currently come from [Transitous](https://transitous.org)
(`api.transitous.org`), which runs [MOTIS](https://github.com/motis-project/motis). Only Bajs is
allowed as a rental system. (`server/` remains in the repo for self-hosting MOTIS and the BRouter
cycle-friendly ride table at `bajsikl.duckdns.org`.)
MOTIS uses live ZET delays and Bajs availability, but its Bajs routing sometimes skips nearby
stations and rides along the quickest streets, ignoring cycle tracks and signed cycle routes. So
the app also plans the Bajs option itself: it compares actual MOTIS walking time across the top
2–3 straight-line nearest usable stations at each end (avoiding railway or Sava river barriers),
fetches the cycle-friendly ride from `BAJS_RIDES` when a self-hosted ride table is configured, and
otherwise routes the ride with MOTIS. MOTIS's own Bajs options that detour more than 150 m past a
closer usable station are dropped, as are its Bajs-only options when the ride comes from the cycle
table and the Bajs option when walking is as quick. For trips more than 15 minutes in the future,
current live bike counts are ignored (with a note that availability is live-only).
Options that combine Bajs with public transport still come from Transitous/MOTIS.

## Run

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. It must be served over HTTP(S), not opened as a file,
and "my location" only works on `localhost` or an HTTPS site.

## Tests & CI

Zero-dependency unit tests cover the shared frontend logic in `lib.js` and the Python build scripts:

```sh
node --check lib.js app.js route.js tools/artifact/glue.js
node --test tests/lib.test.mjs
python3 -m py_compile tools/build_data.py tools/build_artifact.py server/build_rides.py
python3 -m unittest discover -s tests -v
bash -n server/update.sh server/update_rides.sh
```

`.github/workflows/ci.yml` runs these checks on pushes and pull requests.
`.github/workflows/refresh-data.yml` refreshes `data/stops.json` and `data/bajs.json` weekly (and on
manual dispatch), committing only when station or stop data actually changes.

## Refresh data

```sh
python3 tools/build_data.py
```

Rewrites `data/stops.json` and `data/bajs.json` (skipping unchanged files) from:

- ZET GTFS: https://www.zet.hr/gtfs-scheduled/latest
- HŽPP GTFS: https://www.hzpp.hr/GTFS_files.zip (only stations inside the ZET service area)
- Bajs GBFS: https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_hd/en/station_information.json

The HŽPP timetable changes every December; rerun the script after that (or wait for the weekly
GitHub Actions workflow).

## claude.ai artifact version

```sh
python3 tools/build_artifact.py
```

Writes a version of the map that runs as a claude.ai artifact into `build/artifact/` (not committed):
`index.html` plus `tiles/*.txt`. Artifact pages can't load anything from other servers, so the page
carries the libraries pinned in `index.html`, `style.css`, `lib.js`, `app.js`, `route.js` and the
station data, and the tiles folder holds OpenFreeMap's vector tiles, fonts and icons for the ZET
service area (zoom 9–14, about 30 MB; only the parts in view load). `tools/artifact/` has the
artifact-only glue. Downloads are cached in `build/cache/`; delete it to fetch fresh map data.

Publish `index.html` as the page with every `tiles/<name>.txt` beside it at the same path. In the
artifact, route planning, live bike counts, live departures and "my location" don't work (no outside
servers, no location access), and the "Detailed" map style stays blank.

## Route server

`server/` holds the setup of the MOTIS server on an Ubuntu VM (arm64, MOTIS v2.11.4 from its
releases page unpacked into `~/motis`):

- `config.yml`: Croatia street map (Geofabrik), ZET and HŽPP timetables, live ZET delays and the
  Bajs feed (named `hr-bajs`, as on Transitous). MOTIS listens on `127.0.0.1:8080` only.
- `Caddyfile`: HTTPS for `bajsikl.duckdns.org` in front of MOTIS (`/etc/caddy/Caddyfile`), with
  `zstd` + `gzip` compression and short caching on `/api/v1/map/stops` and `/api/v1/geocode`.
- `update.sh`: downloads fresh timetables (the street map on the 1st of the month or with `--osm`)
  with curl timeouts and ZIP CRC validation, backs up inputs while importing into a new data folder,
  switches over and polls readiness, rolling back automatically on failure.
- `motis.service`, `motis-update.{service,timer}` (nightly at 03:30), `duckdns.{service,timer}`
  (keeps the name pointed at the VM; token in `~/.config/duckdns/token`, passed via `curl -K -`):
  copy to `/etc/systemd/system/` and enable. Copy `config.yml` and `update.sh` to `~/motis`.
- `build_rides.py`: the table of rides between Bajs stations. It runs BRouter (unpacked into
  `~/brouter`, with the `E15_N45.rd5` segment file in `~/brouter/segments4`) with HTTP keep-alive
  over every pair of stations up to 10 km apart and atomically swaps `/var/www/bajsikl/rides`
  (a symlink to a timestamped directory) that Caddy serves under `/rides/`. `update_rides.sh`
  (copy both to `~/motis`) refreshes BRouter's map data first; `bajs-rides.{service,timer}` run it
  weekly. BRouter only runs during the build.

Prerequisites on the VM:
- `/var/www/bajsikl` must be owned by `ubuntu` so `build_rides.py` can create and swap the `rides`
  symlink and timestamped sibling directory.
- `ubuntu` needs passwordless `sudo systemctl restart motis` for `motis-update.service`.
- Ports 80 and 443 must be open both in the Oracle security list and in the VM's `iptables`.
