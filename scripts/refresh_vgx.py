"""Build a small, public VGX reference from the complete InferenceX history."""

import argparse
import json
import math
import os
import re
import statistics
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


API = "https://inferencex.semianalysis.com/api/video-runs?format=history&page={}&pages=5"
PLANS = {
    "2622ec83b24a841719992780607bf075efd31c2159df3ffb8b52f6acd85e193e": "h3",
    "87d8a2c9e3111ebbe404a7310c10dfcc66a9f145176fe0d91229653733e98005": "wan22",
}
GPUS = ("A100", "H100", "H200", "B200", "B300", "MI355X")
CARDS = (1, 2, 4, 8)
ENGINES = {"vllm-omni": "omni", "sglang": "sgl"}
MAX_BYTES = 24 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fetch_page(page):
    request = Request(API.format(page), headers={
        "Accept": "application/json", "User-Agent": "VGX-Public-Dashboard/1.0",
    })
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                require(response.geturl() == request.full_url, "Unexpected API redirect")
                require(response.headers.get_content_type() == "application/json", "Unexpected API type")
                body = response.read(MAX_BYTES + 1)
                require(len(body) <= MAX_BYTES, "Oversized VGX page")
                return json.loads(body)
        except (URLError, TimeoutError) as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and exc.code < 500 and exc.code != 429):
                raise
            time.sleep(2 ** attempt)


def history(fetch=fetch_page):
    """Pages can overlap. Keep one copy of each ID and reject conflicting copies."""
    seen = {}
    page = 1
    for _ in range(200):
        data = fetch(page)
        require(type(data["schemaVersion"]) is int and data["schemaVersion"] == 1, "Unknown schema")
        require(isinstance(data["entries"], list) and data["entries"], "Missing history page")
        for entry in data["entries"]:
            key = entry["id"]
            require(isinstance(key, str) and 0 < len(key) <= 256, "Invalid history ID")
            require(seen.setdefault(key, entry) == entry, "Conflicting history entries")
        following = data["nextPage"]
        if following is None:
            return list(seen.values())
        require(type(following) is int and following == page + 5, "Unexpected page sequence")
        page = following
    raise ValueError("History pagination exceeded limit")


def timestamp(value):
    require(isinstance(value, str) and re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,9})?(?:Z|[+-][0-9]{2}:[0-9]{2})",
        value,
    ), "Invalid timestamp")
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def positive(number):
    require(type(number) in (int, float) and math.isfinite(number) and number > 0, "Invalid metric")
    return number


def point(model, gpu, cards):
    require(model in PLANS.values() and gpu in GPUS, "Unsupported model or GPU")
    require(type(cards) is int and cards in CARDS, "Invalid GPU count")
    return model, gpu, cards


def measurements(entries):
    for entry in entries:
        if entry["approved"] is not True or entry["error"]:
            continue
        for source in entry["sources"]:
            if source["kind"] != "observation" or source["execution"] != "complete" or source["error"]:
                continue
            for obs in source["observations"]:
                result = obs["results"]
                if not result:
                    continue
                model = PLANS.get(result["workloadHash"])
                engine = ENGINES.get(result["engine"])
                if model is None or engine is None or result["precision"] != "bf16":
                    continue
                if result["mode"] or result["optimizations"] or result["verified"] is not True:
                    continue
                counts = {"concurrency": 1, "failed": 0, "valid": 20, "completed": 20, "scheduled": 20}
                if obs["status"] != "complete" or any(
                    type(obs[k]) is not int or obs[k] != n for k, n in counts.items()
                ):
                    continue
                key = point(model, obs["hardware"], obs["participating"])
                tp, u = obs["server"]["tp"], obs["server"]["ulysses"]
                require(type(tp) is int and tp in (1, 2) and type(u) is int and u in CARDS
                        and obs["participating"] % (tp * u) == 0, "Invalid parallelism")
                run, runtime = entry["runId"], obs["runtime"]
                require(isinstance(run, str) and re.fullmatch(r"[1-9][0-9]{9,13}", run), "Invalid run")
                require(isinstance(runtime, str) and re.fullmatch(r"[0-9a-f]{40}", runtime), "Invalid runtime")
                observed, published = timestamp(source["observedAt"]), timestamp(entry["publishedAt"])
                samples = result["latencies"]
                require(isinstance(samples, list) and len(samples) == 20, "Incomplete latency samples")
                median = statistics.median(positive(x) for x in samples)
                p50, p90 = positive(result["clientP50"]), positive(obs["p90"])
                require(math.isclose(median, p50, abs_tol=1e-7), "Inconsistent client median")
                require(p50 <= p90 <= max(samples), "Invalid p90")
                energy = None
                if source.get("powerVerified") is True and result.get("powerValid") is True:
                    estimate = positive(obs["avgPowerW"]) * positive(obs["wallSeconds"]) / 20000
                    energy = positive(obs["energyKj"])
                    require(math.isclose(estimate, energy, abs_tol=1e-5), "Inconsistent energy")
                qualified = source.get("releaseQualified", False)
                require(type(qualified) is bool, "Invalid release qualification")
                # No raw API objects or unrestricted strings enter the public file.
                item = dict(run=run, date=observed.date().isoformat(), version=runtime[:8],
                            tp=str(tp), u=str(u), p50_s=p50, p90_s=p90,
                            video_s_per_hour=positive(obs["videoSecondsPerHour"]),
                            energy_kj=energy, qualified=qualified)
                yield key, engine, (observed, published, int(run)), item


def snapshot(entries):
    latest = {}
    for key, engine, order, item in measurements(entries):
        pair = latest.setdefault(key, {})
        if engine not in pair or order > pair[engine][0]:
            pair[engine] = order, item
        elif order == pair[engine][0]:
            require(item == pair[engine][1], "Ambiguous measurement")
    require(latest, "No valid measurements")
    rows = []
    for key in sorted(latest, key=lambda x: (x[0], GPUS.index(x[1]), x[2])):
        model, gpu, cards = key
        pair = {k: item for k, (_, item) in latest[key].items()}
        a, b = pair.get("omni"), pair.get("sgl")
        layout = not (a and b) or (a["tp"], a["u"]) == (b["tp"], b["u"])
        rows.append(dict(model=model, gpu=gpu, cards=cards, layout=layout, omni=a, sgl=b))
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    return {"at": now, "rows": rows}


def validate_coverage(data, previous):
    """A full-history refresh must retain every previously published measurement slot."""
    require(timestamp(data["at"]) >= timestamp(previous["at"]), "Snapshot clock moved backwards")
    rows = {point(r["model"], r["gpu"], r["cards"]): r for r in data["rows"]}
    require(0 < len(previous["rows"]) <= len(rows), "Unexpected coverage loss")
    for old in previous["rows"]:
        key = point(old["model"], old["gpu"], old["cards"])
        require(key in rows, "Lost hardware configuration")
        for name in ENGINES.values():
            if old[name] is not None:
                new = rows[key][name]
                require(new is not None and new["date"] >= old[name]["date"], "Lost or older engine result")


def refresh(output, previous=None, fetch=fetch_page):
    data = snapshot(history(fetch))
    if previous is None and output.exists():
        previous = output
    if previous is not None:
        validate_coverage(data, json.loads(previous.read_text(encoding="utf-8")))
    encoded = json.dumps(data, allow_nan=False, separators=(",", ":")) + "\n"
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
        name = Path(tmp.name)
        try:
            tmp.write(encoded.encode("utf-8"))
            tmp.close()
            os.replace(name, output)
        finally:
            name.unlink(missing_ok=True)
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--previous", type=Path, help="Existing reference JSON to protect from coverage loss")
    args = parser.parse_args()
    result = refresh(args.output, args.previous)
    pairs = sum(row["omni"] is not None and row["sgl"] is not None for row in result["rows"])
    print(f"VGX {result['at']} · {len(result['rows'])} configurations · {pairs} pairs")
