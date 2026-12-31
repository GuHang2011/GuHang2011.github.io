"""Replay six-hour precipitation alerts offline. Requires download.py and data.json."""
import argparse
from bisect import bisect_right
from datetime import datetime, timedelta
from fractions import Fraction
from pathlib import Path
from statistics import mean

from download import START, SNAPSHOT, load

CUTS = (1, 10, 30, 100)  # integer tenths of a millimetre
LABELS = ("0", "0.1-0.9", "1.0-2.9", "3.0-9.9", "10.0+")
HOUR = timedelta(hours=1)


def windows(values, first, stop):
    """Use [t-5, t] for the predictor and [t+1, t+6] for the label."""
    for i in range((first - START) // HOUR, (stop - START) // HOUR, 6):
        if i < 5 or i + 6 >= len(values):
            raise ValueError(f"Incomplete interval at index {i}")
        previous = sum(values[i-5:i+1])
        following = sum(values[i+1:i+7])
        yield previous, int(following >= 10)


def group_rates(rows):
    counts, hits = [0]*5, [0]*5
    for amount, event in rows:
        group = bisect_right(CUTS, amount)
        counts[group] += 1
        hits[group] += event
    if not all(counts):
        raise ValueError("A precipitation group is empty")
    return list(zip(hits, counts))


def matrix(forecasts, actual):
    # Row order: alert, no alert. Column order: event, no event.
    counts = [0]*4
    for alert, event in zip(forecasts, actual):
        counts[2 * (not alert) + (not event)] += 1
    if sum(counts) != len(actual):
        raise ValueError("Missing forecasts")
    return tuple(counts)


def replay(values, thresholds):
    first, cutoff, stop = datetime(2022, 1, 1), datetime(2024, 1, 1), datetime(2025, 1, 1)
    fit = list(windows(values, first, cutoff))
    test = list(windows(values, cutoff, stop))
    if (len(fit), len(test)) != (2920, 1464):
        raise ValueError("Unexpected sample count")
    fitted = group_rates(fit)
    rates = [Fraction(events, total) for events, total in fitted]
    prior = Fraction(sum(y for _, y in fit), len(fit))
    scores = [rates[bisect_right(CUTS, x)] for x, _ in test]
    persist = [int(x >= 10) for x, _ in test]
    actual = [y for _, y in test]

    print("Past 6 h (mm)   Fit events/n    Probability   Test events/n")
    for label, (a, b), rate, (c, d) in zip(LABELS, fitted, rates, group_rates(test)):
        print(f"{label:<14} {a:4}/{b:<5} {float(rate):13.3%}   {c:4}/{d}")
    print(f"Fit base rate {prior} = {float(prior):.3%}, test events {sum(actual)}/{len(test)}")
    print("Threshold      Hit   False   Miss   Correct negative")
    for threshold in thresholds:
        # Compare exact fractions instead of rounded percentages on screen.
        issued = [100 * p >= threshold for p in scores]
        print(f"{threshold:>8}%   ", *[f"{n:6}" for n in matrix(issued, actual)])
    print("Persistence ", *[f"{n:6}" for n in matrix(persist, actual)])
    print("Brier scores (smaller is better)")
    for label, series in (("Binned probability", scores), ("Fixed base rate", [prior]*len(test)),
                          ("Persistence (0/1)", persist)):
        loss = mean((p - y)**2 for p, y in zip(series, actual))
        print(f"{label:<20} {float(loss):.9f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=SNAPSHOT, help="Copy of the archived file")
    parser.add_argument("--threshold", type=int, nargs="+", metavar="PCT",
                        default=[10, 20, 30, 40, 50, 60, 70, 80, 90])
    args = parser.parse_args()
    if any(p < 0 or p > 100 for p in args.threshold):
        parser.error("Use integer percentages from 0 to 100")
    try:
        replay(load(args.data), args.threshold)
    except (OSError, ValueError, TypeError, KeyError, ArithmeticError) as error:
        parser.error(str(error))
