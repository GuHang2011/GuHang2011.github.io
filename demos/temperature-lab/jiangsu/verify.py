"""Check the hourly grid experiment. Python 3.9+, no third-party packages.

python verify.py                 # published forecasts
python verify.py rerun.json      # compare a fresh run to both archived runs
"""
import argparse
from datetime import datetime, timedelta
from decimal import Decimal
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODELS = ROOT.parent / "models"
START = datetime(2024, 2, 1)
HOURS, OFFSET, LEAD = 24 * 24, 48, 6
FEB15 = slice(14 * 24, 15 * 24)


def read(path):
    return json.loads(path.read_bytes(), parse_float=Decimal)


def digest(path):
    return sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def hourly(values, n):
    return len(values) == n and all(type(v) is int or
                                    (isinstance(v, Decimal) and v.is_finite()) for v in values)


def load(path):
    grids = read(ROOT / "grids.json")
    prior = read(MODELS / "predictions.json")
    run = read(path)
    check(digest(ROOT / "grids.json") == run["gridsSHA256"], "Grid input changed")
    check(digest(MODELS / "series.json") == prior["sourceSHA256"] == run["trainingSHA256"],
          "Nanjing input changed")
    check((run["training"], run["trainCount"], run["lead"], run["history"], run["seed"])
          == ("nanjing", 8725, LEAD, 24, 42), "Unexpected training or lead settings")
    check(grids["timezone"] == run["timezone"] == prior["timezone"] == "Asia/Shanghai"
          and grids["stepHours"] == 1 and grids["unit"] == "°C"
          and datetime.fromisoformat(grids["start"]) + timedelta(hours=OFFSET)
          == datetime.fromisoformat(run["start"]) == START, "Time axis or units changed")
    cities = grids["cities"]
    values = {c["id"]: c["temperatures"] for c in cities}
    forecasts = run["forecasts"]
    check(len(cities) == len(values) == len({tuple(c["grid"]) for c in cities}) == 13
          and forecasts.keys() == values.keys(), "Expected 13 distinct, matching grids")
    for city in values:
        check(hourly(values[city], OFFSET + HOURS) and hourly(forecasts[city], HOURS),
              f"{city}: expected 624 valid temperatures and 576 valid forecasts")
    rows = prior["rows"]
    check(len(rows) == HOURS, "Incorrect number of original Nanjing targets")
    for i, r in enumerate(rows):
        t = OFFSET + i
        check(datetime.fromisoformat(r["time"]) == START + timedelta(hours=i)
              and r["actual"] == values["nanjing"][t]
              and r["persistence"] == values["nanjing"][t - LEAD],
              f"Incorrect Nanjing alignment at hour {i}")
    delta = max(abs(forecasts["nanjing"][i] - r["forest"]) for i, r in enumerate(rows))
    print(f"{path.name} vs ../models/predictions.json, max Nanjing difference: {delta:.6f} °C")
    return values, forecasts


def scores(values, forecasts):
    # Index i in the forecast arrays corresponds to index i + 48 in grids.json.
    # Persistence copies the value known six hours before that target.
    def show(name, forest, persistence):
        def mae(errors):
            return sum(abs(x) for x in errors) / len(errors)
        print(f"{name:<17} {mae(forest):9.4f} {mae(persistence):12.4f}"
              f" {mae(forest[FEB15]):12.4f} {mae(persistence[FEB15]):12.4f}")

    print("MAE (°C)             Forest  Persistence   Forest 15th  Persist 15th")
    outside = []
    for city, temps in values.items():
        forest = [y - temps[OFFSET + i] for i, y in enumerate(forecasts[city])]
        persistence = [temps[t - LEAD] - temps[t] for t in range(OFFSET, OFFSET + HOURS)]
        show(city, forest, persistence)
        if city != "nanjing":
            outside.append((forest, persistence))

    # Equal sample counts per city. Pool absolute errors, not signed errors.
    def by_hour(method):
        return [sum(abs(pair[method][i]) for pair in outside) / len(outside) for i in range(HOURS)]
    show("12 non-Nanjing", by_hour(0), by_hour(1))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rerun", type=Path, nargs="?", help="Output of transfer.py --out")
    args = parser.parse_args()
    try:
        values, saved = load(ROOT / "forecasts.json")
        forecasts = saved
        if args.rerun:
            _, forecasts = load(args.rerun)
            delta = max(abs(a - b) for city in saved for a, b in zip(saved[city], forecasts[city]))
            print(f"Maximum rerun deviation from forecasts.json: {delta:.6f} °C")
        scores(values, forecasts)
    except (OSError, ValueError, KeyError, TypeError, ArithmeticError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
