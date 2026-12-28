"""Verify the frozen hindcasts and optionally compare a rerun. Python 3.9+, no dependencies."""
import argparse
import hashlib
import json
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE_SHA = "db31bdae5079a623dce4871af18fce80a5ce9ac28dcf5fa891b051946a6d0a85"
START, VALID, TEST, END = (datetime(2023, 1, 1), datetime(2024, 1, 1),
                           datetime(2024, 2, 1), datetime(2024, 2, 25))
LEAD, HISTORY = 6, 24
HOUR = timedelta(hours=1)
OFFSET = (TEST - START) // HOUR
COUNT = (END - TEST) // HOUR
MODELS = ("linear", "forest", "lstm")
METHODS = ("persistence", "yesterday") + MODELS


def check(ok, message):
    if not ok:
        raise ValueError(message)


def numbers(values, size, name):
    check(len(values) == size and all(type(v) is int or
          (isinstance(v, Decimal) and v.is_finite()) for v in values),
          f"Expected {size} finite values in {name}")


def read_source():
    raw = (ROOT / "series.json").read_bytes()
    # A Windows Git checkout can turn the published LF line endings into CRLF.
    digest = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    check(digest == SOURCE_SHA, "series.json differs from the published ERA5 input")
    source = json.loads(raw, parse_float=Decimal)
    check(source["start"] == START.isoformat(timespec="minutes")
          and source["timezone"] == "Asia/Shanghai" and source["stepHours"] == 1
          and source["field"] == "temperature_2m" and source["unit"] == "°C",
          "Unexpected time axis or field")
    values = source["temperatures"]
    numbers(values, (END - START) // HOUR, "series.json")
    return values, {digest, hashlib.sha256(raw).hexdigest()}


def read_run(path, values, hashes):
    run = json.loads(path.read_bytes(), parse_float=Decimal)
    check(run["sourceSHA256"] in hashes, f"{path.name} uses a different source")
    check((run["lead"], run["history"], run["seed"], run["timezone"]) ==
          (LEAD, HISTORY, 42, "Asia/Shanghai"), "Unexpected run settings")
    counts = {"train": (VALID - START) // HOUR - LEAD - (HISTORY + LEAD - 1),
              "validation": (TEST - VALID) // HOUR - LEAD, "test": COUNT}
    check(run["counts"] == counts, "Unexpected split sizes")
    curve = run["validationMAE"]
    numbers(curve, 30, "validation curve")
    check(min(curve) >= 0 and run["epoch"] == curve.index(min(curve)) + 1,
          "Selected epoch does not match the first minimum validation MAE")
    rows = run["rows"]
    check(len(rows) == COUNT, f"Expected {COUNT} target hours")
    for i, row in enumerate(rows):
        stamp = (TEST + i * HOUR).isoformat(timespec="minutes")
        check(row["time"] == stamp, f"Missing or out-of-order target {stamp}")
        numbers([row[k] for k in ("actual",) + METHODS], 6, stamp)
        for key, lag in (("actual", 0), ("persistence", LEAD), ("yesterday", 24)):
            check(row[key] == values[OFFSET + i - lag], f"{stamp} incorrect {key}")
    print(f"{path.name} OK   {rows[0]['time']} to {rows[-1]['time']} UTC+8   "
          f"{COUNT} targets   epoch {run['epoch']}")
    return rows


def scores(rows):
    print("Method          MAE (C)   RMSE (C)   Days below persistence MAE")
    daily = {}
    for key in METHODS:
        errors = [Decimal(r[key]) - r["actual"] for r in rows]
        absolute = [abs(e) for e in errors]
        mae = sum(absolute) / COUNT
        rmse = (sum(e * e for e in errors) / COUNT).sqrt()
        # Compare exact sums before rounding. Each local day has 24 targets.
        daily[key] = [sum(absolute[i:i+24]) for i in range(0, COUNT, 24)]
        wins = sum(a < b for a, b in zip(daily[key], daily["persistence"]))
        print(f"{key:12} {mae:11.6f} {rmse:10.6f}   {wins:2d}/{COUNT // 24}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rerun", type=Path, nargs="?", help="JSON produced by train.py --out")
    args = parser.parse_args()
    try:
        values, hashes = read_source()
        recorded = read_run(ROOT / "predictions.json", values, hashes)
        scores(recorded)
        if args.rerun:
            fresh = read_run(args.rerun, values, hashes)
            scores(fresh)
            print("Maximum absolute prediction difference (C), rerun vs published")
            for key in MODELS:
                difference = max(abs(Decimal(a[key]) - b[key]) for a, b in zip(fresh, recorded))
                print(f"{key:12} {difference:.6f}")
    except (OSError, ValueError, KeyError, TypeError, ArithmeticError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
