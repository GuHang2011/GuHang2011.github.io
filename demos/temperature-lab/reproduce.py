"""Reproduce the hourly temperature baseline comparison with Python 3.9+."""

import argparse
import json
import math
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

SOURCE = Path(__file__).with_name("data.json")
LEADS = (1, 6, 12, 24)


def load_series(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    values = data.get("temperatures") if isinstance(data, dict) else None
    if not isinstance(values, list) or len(values) != 192:
        raise ValueError("Expected 192 consecutive hourly temperatures.")
    for i, value in enumerate(values):
        if type(value) not in (int, float) or not math.isfinite(value):
            raise ValueError(f"Missing or invalid temperature at hour {i}")
    return values


def score(values, targets, lag):
    # Signed error in tenths of a degree, forecast minus reanalysis reference.
    errors = [values[t - lag] * 10 - values[t] * 10 for t in targets]
    n = len(errors)
    return {
        "mae": sum(abs(e) for e in errors) / n / 10,
        "rmse": math.sqrt(sum(e * e for e in errors) / n) / 10,
        "bias": sum(errors) / n / 10,
    }


def compare(values):
    # Use the same target hours for every lead and both methods.
    windows = [range(48, 192)] + [range(t, t + 24) for t in range(48, 192, 24)]
    for lead in LEADS:
        for day, targets in enumerate(windows):
            yield {
                "horizon": lead,
                "day": day,
                "persistence": score(values, targets, lead),
                "yesterday": score(values, targets, 24),
            }


def format_score(value, *, signed=False):
    # Match the browser's Intl.NumberFormat rounding at the final display step.
    rounded = Decimal(str(value)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
    return format(rounded, "+8.3f" if signed else "8.3f")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Print unrounded results as JSON.")
    args = parser.parse_args()
    try:
        values = load_series(SOURCE)
    except (OSError, ValueError, OverflowError) as error:
        parser.error(str(error))
    results = list(compare(values))
    if args.json:
        print(json.dumps(results, allow_nan=False))
        return
    print("Temperatures in degrees Celsius. Bias = forecast - ERA5 reference.")
    print("Day 1 begins at hour 48. Each day has 24 targets. All = 144 targets.")
    print("Lead   Day  |        Persistence         |   Yesterday, same hour")
    print("            |     MAE     RMSE     Bias  |     MAE     RMSE     Bias")
    for row in results:
        day = row["day"] or "all"
        cells = []
        for key in ("persistence", "yesterday"):
            m = row[key]
            cells.append(" ".join(format_score(m[k], signed=(k == "bias")) for k in ("mae", "rmse", "bias")))
        print(f'{row["horizon"]:3}h   {day:>3}  | {cells[0]}  | {cells[1]}')


if __name__ == "__main__":
    main()
