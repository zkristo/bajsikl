#!/usr/bin/env python3
"""Precompute the cycle-friendly ride between every pair of Bajs stations with BRouter.

MOTIS routes bikes along the quickest streets and ignores cycle tracks and signed cycle
routes. BRouter's "trekking" profile prefers them, so the app takes Bajs rides from the
table this script writes:

  OUT/index.json          station ids and the seconds / metres of every ride
  OUT/<from>/<to>.json    one ride: seconds, metres and its path (encoded polyline)

BRouter (jar, profiles and the segment file covering Zagreb) is expected in ~/brouter;
this script starts it on localhost for the run and stops it afterwards.

Usage: build_rides.py OUT [--sample N]
"""

import argparse
import http.client
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

STATIONS_URL = "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_hd/en/station_information.json"
USER_AGENT = "bajsikl-rides/1.0"
BROUTER = Path.home() / "brouter"
PORT = 17777
THREADS = 4
MAX_BEELINE_METERS = 10_000  # longer rides are not planned as Bajs trips
POLYLINE_PRECISION = 5
STATION_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")

# Bajs bikes are heavy and upright: about 13.5 km/h on the flat instead of trekking's 22.
PROFILE_CHANGES = {
    "assign totalMass  = 90 ": "assign totalMass  = 105 ",
    "assign S_C_x      = 0.225 ": "assign S_C_x      = 0.35 ",
    "assign bikerPower = 100 ": "assign bikerPower = 55 ",
}

_thread_local = threading.local()


def write_profile(profiles):
    text = (profiles / "trekking.brf").read_text()
    for old, new in PROFILE_CHANGES.items():
        if old not in text:
            sys.exit(f"trekking.brf has no line starting with {old!r}")
        text = text.replace(old, new)
    (profiles / "bajs.brf").write_text(text)


def start_brouter():
    release = sorted(BROUTER.glob("brouter-*/"))[-1]
    write_profile(release / "profiles2")
    jar = next(release.glob("brouter-*-all.jar"))
    custom = BROUTER / "custom"
    custom.mkdir(exist_ok=True)
    stderr_file = tempfile.TemporaryFile(mode="w+b")
    process = subprocess.Popen(
        ["java", "-Xmx1g", "-cp", str(jar), "btools.server.RouteServer", str(BROUTER / "segments4"),
         str(release / "profiles2"), str(custom), str(PORT), str(THREADS), "127.0.0.1"],
        stdout=subprocess.DEVNULL, stderr=stderr_file)
    for _ in range(30):
        time.sleep(1)
        if process.poll() is not None:
            break
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=2)
        except urllib.error.HTTPError:
            return process, stderr_file  # it answers, with an error for the empty request
        except OSError:
            continue
        return process, stderr_file
    stderr_file.seek(0)
    tail = stderr_file.read()[-4000:].decode("utf-8", errors="replace")
    stderr_file.close()
    stop_brouter(process)
    sys.exit(f"BRouter did not start\n{tail}".rstrip())


def stop_brouter(process):
    if process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def beeline(a, b):
    lat = math.radians((a["lat"] + b["lat"]) / 2)
    x = math.radians(b["lon"] - a["lon"]) * math.cos(lat)
    y = math.radians(b["lat"] - a["lat"])
    return 6371000 * math.hypot(x, y)


def encode_polyline(points):
    out = []
    last = [0, 0]
    for lon, lat in points:
        for i, value in enumerate((lat, lon)):
            scaled = round(value * 10 ** POLYLINE_PRECISION)
            delta = scaled - last[i]
            last[i] = scaled
            delta = ~(delta << 1) if delta < 0 else delta << 1
            while delta >= 0x20:
                out.append(chr((0x20 | (delta & 0x1F)) + 63))
                delta >>= 5
            out.append(chr(delta + 63))
    return "".join(out)


def _get_connection():
    conn = getattr(_thread_local, "conn", None)
    if conn is None:
        conn = http.client.HTTPConnection("127.0.0.1", PORT, timeout=120)
        _thread_local.conn = conn
    return conn


def _reset_connection():
    conn = getattr(_thread_local, "conn", None)
    if conn is not None:
        try:
            conn.close()
        except OSError:
            pass
        _thread_local.conn = None


def ride(a, b):
    """Seconds, metres and path from station a to b, or None when BRouter finds no way."""
    path = (f"/brouter?lonlats={a['lon']},{a['lat']}|{b['lon']},{b['lat']}"
            "&profile=bajs&alternativeidx=0&format=geojson")
    payload = None
    for attempt in range(2):
        try:
            conn = _get_connection()
            conn.request("GET", path, headers={"Connection": "keep-alive"})
            response = conn.getresponse()
            body = response.read()
            if response.status != 200:
                return None
            payload = json.loads(body)
            break
        except (http.client.HTTPException, OSError, ValueError):
            _reset_connection()
            if attempt == 1:
                return None
    try:
        feature = payload["features"][0]
        properties = feature["properties"]
        return {
            "seconds": int(properties["total-time"]),
            "meters": int(properties["track-length"]),
            "precision": POLYLINE_PRECISION,
            "points": encode_polyline([p[:2] for p in feature["geometry"]["coordinates"]]),
        }
    except (TypeError, ValueError, KeyError, IndexError):
        return None


def atomic_swap(out, target):
    """Atomically point out (a symlink) at target, migrating an existing directory if needed."""
    old_dir = None
    if out.is_symlink():
        old_target = (out.parent / os.readlink(out)).resolve()
        tmp_link = out.with_name(f".{out.name}.tmp-{os.getpid()}")
        if tmp_link.is_symlink() or tmp_link.exists():
            tmp_link.unlink()
        os.symlink(target.name, tmp_link)
        os.replace(tmp_link, out)
        if old_target != target.resolve():
            old_dir = old_target
    elif out.exists():
        old_dir = out.with_name(f"{out.name}.old-{int(time.time())}")
        os.rename(out, old_dir)
        os.symlink(target.name, out)
    else:
        os.symlink(target.name, out)
    if old_dir and old_dir.exists():
        shutil.rmtree(old_dir, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out", type=Path)
    parser.add_argument("--sample", type=int, help="route only N random pairs and report the time")
    args = parser.parse_args()

    out = args.out.resolve() if args.out.is_absolute() else (Path.cwd() / args.out)
    out.parent.mkdir(parents=True, exist_ok=True)

    req = urllib.request.Request(STATIONS_URL, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as response:
        stations = sorted(
            ({"id": str(s["station_id"]), "lat": s["lat"], "lon": s["lon"]} for s in json.load(response)["data"]["stations"]),
            key=lambda s: s["id"])
    if not stations:
        sys.exit("no stations returned from GBFS")
    for s in stations:
        if not STATION_ID_RE.match(s["id"]):
            sys.exit(f"invalid station id: {s['id']!r}")

    pairs = [(a, b) for a in stations for b in stations
             if a is not b and beeline(a, b) <= MAX_BEELINE_METERS]
    if not pairs:
        sys.exit("no station pairs within max distance")
    print(f"{len(stations)} stations, {len(pairs)} rides of up to {MAX_BEELINE_METERS / 1000:.0f} km")
    if args.sample:
        pairs = random.sample(pairs, min(args.sample, len(pairs)))

    target = out.with_name(f"{out.name}.{int(time.time())}")
    shutil.rmtree(target, ignore_errors=True)
    for station in stations:
        (target / station["id"]).mkdir(parents=True)

    process, stderr_file = start_brouter()
    started = time.time()
    try:
        with ThreadPoolExecutor(THREADS) as pool:
            rides = list(pool.map(lambda pair: ride(*pair), pairs))
    finally:
        stderr_file.close()
        stop_brouter(process)
    seconds = time.time() - started
    missing = sum(r is None for r in rides)
    print(f"{len(pairs)} rides in {seconds:.0f} s ({seconds / len(pairs) * 1000:.0f} ms each), {missing} without a route")
    if args.sample:
        shutil.rmtree(target)
        return
    if missing > len(pairs) / 20:
        shutil.rmtree(target)
        sys.exit("too many rides without a route; keeping the old table")

    index = {station["id"]: {} for station in stations}
    for (a, b), found in zip(pairs, rides):
        if found:
            index[a["id"]][b["id"]] = [found["seconds"], found["meters"]]
            (target / a["id"] / f"{b['id']}.json").write_text(json.dumps(found, separators=(",", ":")))
    (target / "index.json").write_text(json.dumps({
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "rides": index,  # kept for older cached clients; new app fetches <from>/<to>.json directly
    }, separators=(",", ":")))

    atomic_swap(out, target)


if __name__ == "__main__":
    main()
