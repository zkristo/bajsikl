import base64
import gzip
import io
import json
import struct
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "server"))

import build_artifact
import build_data
import build_rides


def make_gtfs_zip(path, routes, trips, stop_times, stops):
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("routes.txt", routes)
        zf.writestr("trips.txt", trips)
        zf.writestr("stop_times.txt", stop_times)
        zf.writestr("stops.txt", stops)


class TestBuildData(unittest.TestCase):
    def test_zet_stops_includes_stop_id_and_skips_missing_coords(self):
        with tempfile.TemporaryDirectory() as tmp:
            gtfs = Path(tmp) / "zet.zip"
            make_gtfs_zip(
                gtfs,
                "route_id,route_type,route_short_name\nr1,0,12\n",
                "route_id,trip_id,trip_headsign\nr1,t1,Dubrava\n",
                "trip_id,stop_sequence,stop_id\nt1,1,s1\nt1,2,s2\nt1,3,s3\n",
                "stop_id,stop_name,stop_lat,stop_lon\ns1,Trg,45.813,15.977\ns2,Bad,0,0\ns3,Dubrava,45.825,16.05\n",
            )
            stops = build_data.zet_stops(gtfs)
            self.assertEqual([s["stopId"] for s in stops], ["s1", "s3"])
            self.assertEqual(stops[0]["kind"], "tram")
            self.assertEqual(stops[0]["departures"], 1)
            self.assertEqual(stops[1]["departures"], 0)
            self.assertEqual(stops[0]["directions"], [{"to": "Dubrava", "lines": ["12"]}])

    def test_train_stations_includes_stop_id_bbox_and_skips_missing_coords(self):
        with tempfile.TemporaryDirectory() as tmp:
            gtfs = Path(tmp) / "hzpp.zip"
            make_gtfs_zip(
                gtfs,
                "route_id,route_type,route_short_name\nr1,2,8023\n",
                "route_id,trip_id,trip_headsign\nr1,t1,\n",
                "trip_id,stop_sequence,stop_id\nt1,1,h1\nt1,2,h2\nt1,3,h3\n",
                "stop_id,stop_name,stop_lat,stop_lon\nh1,Zagreb Gl. Kol.,45.805,15.978\nh2,Split,43.505,16.442\nh3,Empty,,\n",
            )
            stations = build_data.train_stations(gtfs, (45.7, 15.8, 45.9, 16.2))
            self.assertEqual(len(stations), 1)
            self.assertEqual(stations[0]["stopId"], "h1")
            self.assertEqual(stations[0]["kind"], "train")
            self.assertEqual(stations[0]["directions"], [{"to": "Empty", "lines": ["8023"]}])

    def test_write_json_skips_unchanged_rewrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            items = [{"name": "A"}]
            sources = ["https://example.com"]
            with mock.patch.object(build_data, "OUT_DIR", out_dir):
                build_data.write_json("stops.json", items, sources)
                first = (out_dir / "stops.json").read_text(encoding="utf-8")
                build_data.write_json("stops.json", items, sources)
                second = (out_dir / "stops.json").read_text(encoding="utf-8")
                self.assertEqual(first, second)

                build_data.write_json("stops.json", [{"name": "B"}], sources)
                third = json.loads((out_dir / "stops.json").read_text(encoding="utf-8"))
                self.assertEqual(third["items"], [{"name": "B"}])


class TestBuildRides(unittest.TestCase):
    def test_encode_polyline_matches_standard_example(self):
        # Google polyline docs take (lat, lon); build_rides expects GeoJSON (lon, lat)
        points = [(-120.2, 38.5), (-120.95, 40.7), (-126.453, 43.252)]
        self.assertEqual(build_rides.encode_polyline(points), "_p~iF~ps|U_ulLnnqC_mqNvxq`@")

    def test_beeline_reasonable_for_zagreb(self):
        a = {"lat": 45.8131, "lon": 15.9772}
        b = {"lat": 45.8050, "lon": 15.9788}
        dist = build_rides.beeline(a, b)
        self.assertTrue(850 < dist < 960, f"unexpected distance: {dist}")

    def test_atomic_swap_migrates_directory_and_replaces_symlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            out = base / "rides"
            out.mkdir()
            (out / "old.txt").write_text("v0")

            v1 = base / "rides.1"
            v1.mkdir()
            (v1 / "marker.txt").write_text("v1")
            build_rides.atomic_swap(out, v1)
            self.assertTrue(out.is_symlink())
            self.assertEqual((out / "marker.txt").read_text(), "v1")

            v2 = base / "rides.2"
            v2.mkdir()
            (v2 / "marker.txt").write_text("v2")
            build_rides.atomic_swap(out, v2)
            self.assertTrue(out.is_symlink())
            self.assertEqual((out / "marker.txt").read_text(), "v2")
            self.assertFalse(v1.exists())


class TestBuildArtifact(unittest.TestCase):
    def test_tile_math_roundtrip(self):
        x, y = build_artifact.tile_xy(45.8131, 15.9772, 12)
        self.assertLessEqual(build_artifact.tile_lon(x, 12), 15.9772)
        self.assertGreaterEqual(build_artifact.tile_lon(x + 1, 12), 15.9772)
        self.assertGreaterEqual(build_artifact.tile_lat(y, 12), 45.8131)
        self.assertLessEqual(build_artifact.tile_lat(y + 1, 12), 45.8131)

    def test_write_pack_header_and_payload(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            (out / "tiles").mkdir()
            with mock.patch.object(build_artifact, "OUT", out):
                build_artifact.write_pack("lo", {"a": b"hello", "b": b"world!"})
            raw_b64 = (out / "tiles" / "lo.txt").read_bytes()
            raw = gzip.decompress(base64.b64decode(raw_b64))
            header_len = struct.unpack("<I", raw[:4])[0]
            index = json.loads(raw[4:4 + header_len])
            body = raw[4 + header_len:]
            self.assertEqual(body[index["a"][0]:index["a"][0] + index["a"][1]], b"hello")
            self.assertEqual(body[index["b"][0]:index["b"][0] + index["b"][1]], b"world!")


if __name__ == "__main__":
    unittest.main()
