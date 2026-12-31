"""Check the published predictions and optionally a fresh rerun. Python 3.9+."""
import argparse
from datetime import datetime, timedelta
from decimal import Decimal
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODELS = ROOT.parent / "models"
SOURCE = "db31bdae5079a623dce4871af18fce80a5ce9ac28dcf5fa891b051946a6d0a85"
ARCHIVE = "29471b6376f7361f55885797d9631b093f2e6e0806220e8042851b688499c374"
CONFIGS = ("full", "noClock", "short", "instant")
HOUR = timedelta(hours=1)
START, TEST, END = datetime(2023, 1, 1), datetime(2024, 2, 1), datetime(2024, 2, 25)
SIZE = (END - TEST) // HOUR


def check(ok, message):
    if not ok:
        raise ValueError(message)


def read(path, digest=None):
    raw = path.read_bytes().replace(b"\r\n", b"\n")
    if digest:
        check(hashlib.sha256(raw).hexdigest() == digest, f"{path.name} differs from the archive")
    return json.loads(raw, parse_float=Decimal)


def check_run(run, temperatures, original):
    check(run["sourceSHA256"] == SOURCE and run["timezone"] == "Asia/Shanghai", "Unexpected input")
    check((run["lead"], run["history"], run["train"], run["test"], run["seed"]) ==
          (6, 24, 8725, SIZE, 42), "Unexpected settings or sample sizes")
    rows = run["rows"]
    check(len(rows) == len(original) == SIZE, "Expected 576 forecasts")
    for i, row in enumerate(rows):
        dt = TEST + i * HOUR
        t = (dt - START) // HOUR
        check(row["time"] == dt.isoformat(timespec="minutes") == original[i]["time"], str(dt))
        check(row["actual"] == temperatures[t] and row["persistence"] == temperatures[t-6],
              f"Reference or persistence mismatch at {dt}")
        check(row["full"] == original[i]["forest"], f"Original forecast mismatch at {dt}")
    check(set(run["sensitivity"]) == {"7", "2024"}, "Missing sensitivity check")
    runs = {"42": {k: [row[k] for row in rows] for k in CONFIGS}, **run["sensitivity"]}
    for seed, columns in runs.items():
        check(set(columns) == set(CONFIGS), f"Unexpected variant at seed {seed}")
        for key, col in columns.items():
            check(len(col) == SIZE and all(type(v) is int or
                  (isinstance(v, Decimal) and v.is_finite()) for v in col),
                  f"Invalid forecasts in {seed}/{key}")
    return runs


def report(seed, predictions, actual):
    errors = {}
    for name in CONFIGS:
        ae = [abs(v - ref) for v, ref in zip(predictions[name], actual)]
        errors[name] = ae
        rmse = (sum(e**2 for e in ae) / SIZE).sqrt()
        print(f"{seed:>4} {name:8} MAE={sum(ae)/SIZE:.6f}  RMSE={rmse:.6f}")
    for without, with_clock in (("noClock", "full"), ("instant", "short")):
        delta = [a-b for a, b in zip(errors[without], errors[with_clock])]
        hours = sum(d > 0 for d in delta)
        days = sum(sum(delta[i:i+24]) > 0 for i in range(0, SIZE, 24))
        print(f"  MAE({without}) - MAE({with_clock}) = {sum(delta)/SIZE:+.6f} C. "
              f"Clock lowers error on {hours}/{SIZE} hours and {days}/24 days.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, default=MODELS)
    parser.add_argument("rerun", nargs="?", type=Path, help="JSON output from train.py")
    args = parser.parse_args()
    try:
        values = read(args.models / "series.json", SOURCE)["temperatures"]
        old = read(args.models / "predictions.json")["rows"]
        data = read(ROOT / "results.json", ARCHIVE)
        published = check_run(data, values, old)
        actual = [row["actual"] for row in data["rows"]]
        for seed, predictions in published.items():
            report(seed, predictions, actual)
        if args.rerun:
            other = check_run(read(args.rerun), values, old)
            check(other == published, "A forecast differs from the published six-decimal results")
            print("All 6,912 forecast values match.")
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError) as err:
        parser.error(str(err))


if __name__ == "__main__":
    main()

