"""Fetch or verify the single-grid ERA5 archive. Python 3.9+, standard library."""
import argparse
from datetime import datetime, timedelta
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path
from urllib.request import Request, urlopen

START = datetime(2021, 12, 31)
STOP = datetime(2025, 1, 2)
LENGTH = (STOP - START).days * 24
SOURCE = {
    "name": "ERA5 · C3S / ECMWF via Open-Meteo",
    "provider": "https://open-meteo.com/",
    "doi": "https://doi.org/10.24381/cds.adbb2d47",
    "license": "https://creativecommons.org/licenses/by/4.0/",
    "url": ("https://archive-api.open-meteo.com/v1/archive?latitude=32.06&longitude=118.80"
            "&start_date=2021-12-31&end_date=2025-01-01&hourly=precipitation"
            "&models=era5&timezone=Asia%2FShanghai"),
    "request": [32.06, 118.8], "grid": [32.0, 118.75], "elevation_m": 13.0,
    "timezone": "Asia/Shanghai", "utc_offset_seconds": 28800,
    "variable": "precipitation", "unit": "0.1 mm", "stepHours": 1,
    "interval": "preceding hour, ending at timestamp",
}
SNAPSHOT = Path(__file__).with_name("data.json")
DIGEST = "c9bd61cc68c60fa78d351a46ad6cf7bcb9b9c6aa83adfa05f734588ca15ffe54"


def stamp(i):
    return (START + timedelta(hours=i)).isoformat(timespec="minutes")


def extract(response):
    if (response["timezone"] != SOURCE["timezone"]
            or response["utc_offset_seconds"] != SOURCE["utc_offset_seconds"]
            or response["hourly_units"] != {"time": "iso8601", "precipitation": "mm"}
            or [response["latitude"], response["longitude"]] != SOURCE["grid"]
            or response["elevation"] != SOURCE["elevation_m"]):
        raise ValueError("Different grid, elevation, timezone or units")
    hours = response["hourly"]
    if hours["time"] != [stamp(i) for i in range(LENGTH)]:
        raise ValueError("Unexpected gap, duplicate or shift in hourly timestamps")
    values = []
    for i, value in enumerate(hours["precipitation"]):
        if (type(value) not in (Decimal, int) or not Decimal(value).is_finite()
                or value < 0 or value*10 != int(value*10)):
            raise ValueError("Missing, negative or non-tenth-mm value at " + stamp(i))
        values.append(int(value*10))
    if len(values) != LENGTH:
        raise ValueError("Precipitation array does not match the time axis")
    return {"source": SOURCE, "start": stamp(0), "values": values}


def load(path):
    raw = path.read_bytes().replace(b"\r\n", b"\n")
    data = json.loads(raw)
    values = data["values"]
    if (data["source"] != SOURCE or data["start"] != stamp(0)
            or len(values) != LENGTH or any(type(v) is not int or v < 0 for v in values)):
        raise ValueError("Unexpected metadata, missing hours or invalid precipitation")
    digest = sha256(raw).hexdigest()
    if digest != DIGEST:
        raise ValueError(f"File differs from the published snapshot ({digest})")
    return values


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--out", type=Path, help="Request the series and save to a new file")
    group.add_argument("--check", type=Path, help="Check an existing file offline")
    args = parser.parse_args()
    path = args.out or args.check or SNAPSHOT
    try:
        if args.out:
            if path.exists() or not path.parent.is_dir():
                parser.error("Choose a new filename in an existing folder")
            request = Request(SOURCE["url"], headers={"User-Agent": "NanjingPrecipStudy/1.0"})
            with urlopen(request, timeout=45) as response:
                data = extract(json.load(response, parse_float=Decimal))
            text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            with path.open("xb") as file:
                file.write((text + "\n").encode("utf-8"))
        values = load(path)
        print(f"{path.name}: {len(values)} hours matching the archive, UTC+8")
        print("SHA-256", DIGEST)
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
