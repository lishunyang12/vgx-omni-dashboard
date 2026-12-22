"""Offline tests using only synthetic observations."""

import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

if __package__:
    from . import refresh_vgx as v
else:
    import refresh_vgx as v


def entry(number=1, engine="vllm-omni", day=1, p50=15):
    plan = next(iter(v.PLANS))
    results = dict(workloadHash=plan, engine=engine, precision="bf16", mode=None,
                   optimizations=[], verified=True, clientP50=p50, latencies=[p50] * 20,
                   powerValid=True)
    observation = dict(results=results, concurrency=1, status="complete", failed=0, valid=20,
                       scheduled=20, completed=20, hardware="H200", participating=4,
                       server=dict(tp=1, ulysses=4), runtime="a" * 40, p90=p50,
                       avgPowerW=1000, wallSeconds=300, energyKj=15, videoSecondsPerHour=1200)
    source = dict(kind="observation", execution="complete", error=None,
                  observations=[observation], observedAt=f"2026-01-{day:02d}T01:12:00Z",
                  releaseQualified=False, powerVerified=True)
    return dict(id=f"record-{number}", approved=True, error=None, sources=[source],
                runId=str(10000000000 + number), publishedAt="2026-02-01T12:00:00Z")


def page(*entries, following=None):
    return dict(schemaVersion=1, entries=list(entries), nextPage=following)


class HistoryTests(unittest.TestCase):
    def test_overlap_and_conflicts(self):
        pages = {1: page(entry(), following=6), 6: page(entry(), entry(2))}
        self.assertEqual(len(v.history(pages.__getitem__)), 2)
        pages[6]["entries"][0]["approved"] = False
        with self.assertRaises(ValueError):
            v.history(pages.__getitem__)

    def test_invalid_and_missing_pages(self):
        for bad in (page(), page(entry(), following=1), page(entry(), following=11),
                    page(entry(), following="6"), dict(page(entry()), schemaVersion=2)):
            with self.subTest(data=bad), self.assertRaises(ValueError):
                v.history(lambda _: bad)

    def test_measurement_time_precedes_publication_time_and_speed(self):
        old = entry(p50=12)
        old["publishedAt"] = "2026-03-01T00:00:00Z"
        newer = entry(2, day=2, p50=15)
        latest = entry(3, day=2, p50=16)
        latest["publishedAt"] = "2026-02-01T12:00:01Z"
        latest["sources"][0]["releaseQualified"] = True
        sgl = entry(4, engine="sglang")
        sgl["sources"][0]["observations"][0]["server"] = dict(tp=2, ulysses=2)
        entries = [newer, sgl, latest, old]
        rows = v.snapshot(entries)["rows"]
        self.assertEqual(rows, v.snapshot(reversed(entries))["rows"])
        self.assertEqual(len(rows), 1)
        self.assertFalse(rows[0]["layout"])
        self.assertEqual(rows[0]["omni"], {
            "run": "10000000003", "date": "2026-01-02", "version": "aaaaaaaa",
            "tp": "1", "u": "4", "p50_s": 16, "p90_s": 16,
            "video_s_per_hour": 1200, "energy_kj": 15, "qualified": True,
        })
        self.assertFalse(rows[0]["sgl"]["qualified"])

    def test_single_engine_and_exclusions(self):
        valid = entry()
        valid["sources"][0]["observations"][0]["results"]["workloadHash"] = next(
            key for key, model in v.PLANS.items() if model == "wan22"
        )
        excluded = []
        for key, value in (("precision", "fp8"), ("optimizations", ["other"]), ("verified", False),
                           ("workloadHash", "different-plan"), ("mode", "extra"), ("engine", "other")):
            item = entry()
            item["sources"][0]["observations"][0]["results"][key] = value
            excluded.append(item)
        for key, value in (("valid", 19), ("completed", 19), ("concurrency", 2),
                           ("failed", 1), ("scheduled", 21), ("status", "partial")):
            item = entry()
            item["sources"][0]["observations"][0][key] = value
            excluded.append(item)
        excluded.append(dict(entry(), approved=False))
        rows = v.snapshot([*excluded, valid])["rows"]
        self.assertEqual([row["model"] for row in rows], ["wan22"])
        self.assertIsNone(rows[0]["sgl"])
        self.assertTrue(rows[0]["layout"])
        with self.assertRaises(ValueError):
            v.snapshot(excluded)

    def test_unverified_energy_never_hides_latency(self):
        for flag in ("powerValid", "powerVerified"):
            item = entry()
            source = item["sources"][0]
            obs = source["observations"][0]
            (source if flag == "powerVerified" else obs["results"])[flag] = False
            del obs["energyKj"]
            result = v.snapshot([item])["rows"][0]["omni"]
            self.assertIsNone(result["energy_kj"])
            self.assertEqual(result["p50_s"], 15)

    def test_reject_invalid_metrics_and_unrestricted_strings(self):
        bad_values = [
            ("entry", "runId", "12345678900/extra"),
            ("source", "observedAt", "2026-03-30"),
            ("source", "releaseQualified", "false"),
            ("obs", "runtime", "a" * 39 + "!"),
            ("obs", "hardware", "other"), ("obs", "participating", 3),
            ("obs", "participating", True), ("obs", "p90", float("inf")),
            ("obs", "p90", 12), ("obs", "videoSecondsPerHour", float("nan")),
            ("obs", "energyKj", 150), ("obs", "avgPowerW", -1),
            ("obs", "server", {"tp": 2, "ulysses": 4}),
            ("results", "clientP50", 16), ("results", "latencies", [15] * 19),
            ("results", "latencies", [float("nan")] + [15] * 19),
        ]
        for level, key, bad in bad_values:
            item = entry()
            source = item["sources"][0]
            obs = source["observations"][0]
            locations = dict(entry=item, source=source, obs=obs, results=obs["results"])
            locations[level][key] = bad
            with self.subTest(field=key), self.assertRaises(ValueError):
                v.snapshot([item])

    def test_failed_refresh_preserves_previous_output(self):
        with tempfile.TemporaryDirectory() as dirname:
            output = Path(dirname) / "reference.json"
            current = entry(day=2)
            paired = entry(2, "sglang")
            other = entry(3)
            other["sources"][0]["observations"][0]["hardware"] = "B200"
            v.refresh(output, fetch=lambda _: page(current, paired, other))
            original = output.read_bytes()
            replacement = deepcopy(other)
            replacement["sources"][0]["observations"][0]["hardware"] = "A100"
            for records in ([current, paired], [current, paired, replacement],
                            [current, other], [entry(), paired, other]):
                with self.assertRaises(ValueError):
                    v.refresh(output, fetch=lambda _: page(*records))
                self.assertEqual(output.read_bytes(), original)
            separate = output.with_name("new.json")
            with self.assertRaises(ValueError):
                v.refresh(separate, previous=output, fetch=lambda _: page(current))
            self.assertFalse(separate.exists())
            self.assertEqual(output.read_bytes(), original)
            self.assertEqual(len(json.loads(original)["rows"]), 2)


if __name__ == "__main__":
    unittest.main()
