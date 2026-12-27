#!/bin/bash
# Download fresh timetables (and, on the 1st of the month or with --osm, the street
# map), import them into a new data folder and switch the server over to it.
# The old data and inputs stay in use if a download or the import fails.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

fetch() { # url file min_bytes
  curl -fsSL --retry 3 --connect-timeout 30 --max-time 600 -o "$2.new" "$1"
  [ "$(stat -c %s "$2.new")" -ge "$3" ] || { echo "$2: download too small" >&2; rm -f "$2.new"; return 1; }
}

fetch https://www.zet.hr/gtfs-scheduled/latest zet.zip 1000000
fetch https://www.hzpp.hr/GTFS_files.zip hzpp.zip 500000
python3 -c 'import sys, zipfile; bad = [(f, b) for f in sys.argv[1:] if (b := zipfile.ZipFile(f).testzip())]; sys.exit(f"corrupt zip: {bad}" if bad else 0)' zet.zip.new hzpp.zip.new
if [ "${1:-}" = --osm ] || [ "$(date +%d)" = 01 ] || [ ! -f croatia.osm.pbf ]; then
  fetch https://download.geofabrik.de/europe/croatia-latest.osm.pbf croatia.osm.pbf 100000000
fi

switched=()
for f in zet.zip hzpp.zip croatia.osm.pbf; do
  if [ -f "$f.new" ]; then
    [ -f "$f" ] && cp -f "$f" "$f.prev"
    mv "$f.new" "$f"
    switched+=("$f")
  fi
done

rm -rf data.new
if ! ./motis import -c config.yml -d data.new > import.log 2>&1; then
  echo "import failed, see import.log" >&2
  rm -rf data.new
  for f in "${switched[@]}"; do
    [ -f "$f.prev" ] && mv -f "$f.prev" "$f"
  done
  exit 1
fi
for f in "${switched[@]}"; do
  rm -f "$f.prev"
done

rm -rf data.old
[ -d data ] && mv data data.old
mv data.new data
sudo systemctl restart motis

ready=false
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 -o /dev/null 'http://127.0.0.1:8080/api/v1/geocode?text=Jarun'; then
    ready=true
    break
  fi
  sleep 2
done

if [ "$ready" = true ]; then
  rm -rf data.old
else
  echo "server did not come up on the new data, going back to the old" >&2
  rm -rf data.bad && mv data data.bad
  [ -d data.old ] && mv data.old data
  sudo systemctl restart motis
  exit 1
fi
