"""Refit the original Nanjing forest once. Apply it unchanged to all 13 grids."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import platform

for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestRegressor

ROOT = Path(__file__).resolve().parent
ORIGINAL = ROOT.parent / "models"
SEED, LEAD, HISTORY = 42, 6, 24


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def features(values, targets, mean, sd):
    # Every series starts at local midnight. The last input is the issue hour.
    origins = targets - LEAD
    take = origins[:, None] - np.arange(HISTORY - 1, -1, -1)
    if take.min() < 0 or targets.max() >= len(values):
        raise ValueError("Incomplete window")
    angle = 2 * np.pi * (origins % 24) / 24
    return np.column_stack(((values[take] - mean) / sd, np.sin(angle), np.cos(angle)))


def fit(source):
    # Exactly the targets and scaler in ../models/train.py. Neither test features
    # nor temperatures from other locations enter the fit.
    targets = np.arange(HISTORY + LEAD - 1, 365 * 24 - LEAD)
    inputs = source[:targets[-1] - LEAD + 1]
    mean, sd = inputs.mean(), inputs.std()
    x = features(source, targets, mean, sd)
    delta = source[targets] - source[targets - LEAD]
    forest = RandomForestRegressor(n_estimators=100, min_samples_leaf=5,
                                   random_state=SEED, n_jobs=1).fit(x, delta)
    return forest, mean, sd


def run():
    source_path = ORIGINAL / "series.json"
    saved = json.loads((ORIGINAL / "predictions.json").read_bytes())
    if saved["sourceSHA256"] != digest(source_path):
        raise ValueError("Nanjing training series has changed")
    source = np.asarray(json.loads(source_path.read_bytes())["temperatures"], dtype=float)
    model, mean, sd = fit(source)
    grid_path = ROOT / "grids.json"
    data = json.loads(grid_path.read_bytes())
    cities = data["cities"]
    if (data["start"] != "2024-01-30T00:00" or data["timezone"] != "Asia/Shanghai"
            or data["stepHours"] != 1 or data["unit"] != "°C" or len(cities) != 13
            or len({c["id"] for c in cities}) != 13
            or len({tuple(c["grid"]) for c in cities}) != 13):
        raise ValueError("Check grid coverage and timestamps")
    targets = np.arange(48, 624)
    forecasts = {}
    for city in cities:
        key = city["id"]
        values = np.asarray(city["temperatures"], dtype=float)
        if values.shape != (624,) or not np.isfinite(values).all():
            raise ValueError("Incomplete temperatures at " + key)
        x = features(values, targets, mean, sd)
        prediction = values[targets - LEAD] + model.predict(x)
        forecasts[key] = [round(float(v), 6) for v in prediction]
        if key == "nanjing" and not np.array_equal(source[-624:], values):
            raise ValueError("Original Nanjing temperatures differ")
        print(key, "MAE", round(float(np.abs(prediction-values[targets]).mean()), 6))
    prior = np.array([r["forest"] for r in saved["rows"]])
    print("Largest deviation from original Nanjing run (°C):",
          np.abs(np.asarray(forecasts["nanjing"]) - prior).max())
    return dict(start="2024-02-01T00:00", timezone=data["timezone"], lead=LEAD,
                history=HISTORY, seed=SEED, training="nanjing", trainCount=8725,
                trainingSHA256=digest(source_path), gridsSHA256=digest(grid_path),
                versions=dict(python=platform.python_version(), numpy=np.__version__,
                              sklearn=sklearn.__version__), forecasts=forecasts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("rerun.json"))
    path = parser.parse_args().out
    if path.exists():
        parser.error("Choose a new output path")
    result = run()
    with path.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(result, out, allow_nan=False, separators=(",", ":"))
        out.write("\n")
