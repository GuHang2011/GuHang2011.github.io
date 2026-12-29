"""Check the published sample, or fetch the same ERA5 temperature series again.

Python 3.9+, standard library. Run without arguments for offline verification.
Use --out fresh.json to fetch from Open-Meteo, or --check fresh.json to
validate a saved copy. An existing file is never overwritten.
"""
import argparse
from datetime import datetime, timedelta
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
DIGEST = "3fbaa6bea5485fedcbccccd3220b74b6553506734153d4466cdc4f01ea24a1d2"
START = datetime(2024, 1, 30)
HOURS = [(START + timedelta(hours=i)).isoformat(timespec="minutes") for i in range(624)]
# Approximate urban locations, not observing stations or area averages.
POINTS = [
    ("nanjing", "南京", "Nanjing", 32.06, 118.80),
    ("wuxi", "无锡", "Wuxi", 31.49, 120.31),
    ("xuzhou", "徐州", "Xuzhou", 34.20, 117.28),
    ("changzhou", "常州", "Changzhou", 31.81, 119.97),
    ("suzhou", "苏州", "Suzhou", 31.30, 120.58),
    ("nantong", "南通", "Nantong", 31.98, 120.89),
    ("lianyungang", "连云港", "Lianyungang", 34.60, 119.22),
    ("huaian", "淮安", "Huai’an", 33.55, 119.11),
    ("yancheng", "盐城", "Yancheng", 33.35, 120.16),
    ("yangzhou", "扬州", "Yangzhou", 32.39, 119.41),
    ("zhenjiang", "镇江", "Zhenjiang", 32.19, 119.43),
    ("taizhou", "泰州", "Taizhou", 32.46, 119.92),
    ("suqian", "宿迁", "Suqian", 33.96, 118.28),
]
HEADER = dict(start=HOURS[0], timezone="Asia/Shanghai", unit="°C", stepHours=1,
              source="ERA5 · C3S / ECMWF via Open-Meteo (https://open-meteo.com/)",
              license="https://creativecommons.org/licenses/by/4.0/",
              doi="https://doi.org/10.24381/cds.adbb2d47")


def location(point):
    key, zh, en, lat, lon = point
    query = urlencode(dict(latitude=f"{lat:.2f}", longitude=f"{lon:.2f}",
                           start_date=HOURS[0][:10], end_date=HOURS[-1][:10],
                           hourly="temperature_2m", timezone=HEADER["timezone"],
                           models="era5", temperature_unit="celsius"))
    url = "https://archive-api.open-meteo.com/v1/archive?" + query
    return dict(id=key, zh=zh, en=en, request=[lat, lon], url=url)


def read_api(url):
    request = Request(url, headers={"User-Agent": "JiangsuTemperatureStudy/1.0"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                return json.load(response)
        except HTTPError as exc:
            if exc.code < 500 or attempt == 2:
                raise
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)


def extract(point, response):
    key, zh, en, lat, lon = point
    if (response["timezone"] != HEADER["timezone"] or response["utc_offset_seconds"] != 28800
            or response["hourly_units"] != {"time": "iso8601", "temperature_2m": "°C"}
            or response["hourly"]["time"] != HOURS):
        raise ValueError(f"{key}: unexpected time axis, UTC offset or units")
    return dict(id=key, zh=zh, en=en, request=[lat, lon],
                grid=[response["latitude"], response["longitude"]],
                elevation_m=response["elevation"], url=location(point)["url"],
                temperatures=response["hourly"]["temperature_2m"])


def numeric(value):
    return type(value) in (float, int) and isfinite(value)


def validate(data):
    if any(data[k] != v for k, v in HEADER.items()) or len(data["cities"]) != len(POINTS):
        raise ValueError("Unexpected metadata or location count")
    grids = set()
    for city, point in zip(data["cities"], POINTS):
        key = point[0]
        if any(city[k] != v for k, v in location(point).items()):
            raise ValueError(f"{key}: unexpected location or query")
        values = city["temperatures"]
        if len(values) != len(HOURS) or not all(numeric(t) and -100 < t < 70 for t in values):
            raise ValueError(f"{key}: missing or invalid hourly value")
        grid = tuple(city["grid"])
        if (len(grid) != 2 or not all(numeric(c) for c in grid)
                or any(abs(a - b) > 0.25 for a, b in zip(grid, city["request"]))
                or grid in grids or not numeric(city["elevation_m"])):
            raise ValueError(f"{key}: invalid or repeated grid")
        grids.add(grid)
    print(f"{len(grids)} grids x {len(HOURS)} hourly temperatures, UTC+8")
    previous = ROOT.parent / "models" / "series.json"
    if previous.is_file():
        old = json.loads(previous.read_bytes())
        nj = data["cities"][0]
        match = (nj["grid"] == old["grid"] and nj["elevation_m"] == old["elevation_m"]
                 and nj["temperatures"] == old["temperatures"][-len(HOURS):])
        print("Nanjing overlap with the training study:", "identical" if match else "changed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", type=Path, help="Read and verify a local file")
    group.add_argument("--out", type=Path, help="Download to a new file")
    args = parser.parse_args()
    try:
        if args.out:
            if args.out.exists() or not args.out.parent.is_dir():
                parser.error("Choose an unused filename in an existing directory")
            cities = []
            for point in POINTS:
                print("Fetching", point[2], flush=True)
                cities.append(extract(point, read_api(location(point)["url"])))
            data = dict(HEADER, cities=cities)
            validate(data)
            raw = (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
            with args.out.open("xb") as dest:
                dest.write(raw)
        else:
            raw = (args.check or ROOT / "grids.json").read_bytes().replace(b"\r\n", b"\n")
            validate(json.loads(raw))
        digest = sha256(raw).hexdigest()
        print("SHA-256", digest)
        if digest != DIGEST:
            parser.error("The file differs from the frozen snapshot. Compare the source before using it.")
        print("Matches the published grids.json")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
