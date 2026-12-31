"""Refit four forests from the same Nanjing hourly temperatures. CPU only."""
import argparse
from datetime import datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import platform

for key in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[key] = "1"

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestRegressor

MODELS = Path(__file__).resolve().parents[1] / "models"
SEEDS = (42, 7, 2024)
LEAD = 6
HISTORY = 24
SOURCE = "db31bdae5079a623dce4871af18fce80a5ce9ac28dcf5fa891b051946a6d0a85"


def read_data(path):
    raw = path.read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(raw).hexdigest() != SOURCE:
        raise ValueError("Expected the original series.json from ../models/")
    values = np.asarray(json.loads(raw)["temperatures"], dtype=np.float64)
    if values.shape != (420 * 24,) or not np.isfinite(values).all():
        raise ValueError("Expected 10,080 hourly observations")
    return values


def inputs(values, targets, mean, std):
    issue = targets - LEAD
    offsets = np.arange(HISTORY - 1, -1, -1)
    history = (values[issue[:, None] - offsets] - mean) / std
    phase = 2 * np.pi * (issue % 24) / 24
    clock = np.column_stack((np.sin(phase), np.cos(phase)))
    latest = history[:, -1:]
    return dict(full=np.column_stack((history, clock)), noClock=history,
                short=np.column_stack((latest, clock)), instant=latest)


def fit_all(values, train, test, seed):
    # Use only the history covered by the original training inputs.
    seen = values[:train[-1] - LEAD + 1]
    mean, std = seen.mean(), seen.std()
    X = inputs(values, train, mean, std)
    forecast_X = inputs(values, test, mean, std)
    y = values[train] - values[train - LEAD]
    predictions = {}
    for name, features in X.items():
        forest = RandomForestRegressor(n_estimators=100, min_samples_leaf=5,
                                       random_state=seed, n_jobs=1)
        forest.fit(features, y)
        forecast = values[test - LEAD] + forest.predict(forecast_X[name])
        preds = [round(float(f), 6) for f in forecast]
        predictions[name] = preds
        err = np.array(preds) - values[test]
        print(f"{seed:4d} {name:8s}  MAE={np.abs(err).mean():.6f}  "
              f"RMSE={np.sqrt(np.mean(err**2)):.6f}  02/15 10:00={preds[346]}", flush=True)
    return predictions


def run(models):
    values = read_data(models / "series.json")
    train = np.arange(HISTORY + LEAD - 1, 365 * 24 - LEAD)
    test = np.arange(396 * 24, 420 * 24)
    main = fit_all(values, train, test, SEEDS[0])
    start = datetime(2023, 1, 1)
    rows = [dict(time=(start + timedelta(hours=int(t))).isoformat(timespec="minutes"),
                 actual=float(values[t]), persistence=float(values[t - LEAD]),
                 **{key: arr[i] for key, arr in main.items()}) for i, t in enumerate(test)]
    original = json.loads((models / "predictions.json").read_bytes())["rows"]
    if len(rows) != len(original) or any(a["time"] != b["time"] or a["full"] != b["forest"]
                                          for a, b in zip(rows, original)):
        raise ValueError("Seed 42 differs from the original forecast. Check the library versions.")
    print("All 576 original forecasts match at six decimals.", flush=True)
    extra = {str(s): fit_all(values, train, test, s) for s in SEEDS[1:]}
    return dict(lead=LEAD, history=HISTORY, seed=SEEDS[0], timezone="Asia/Shanghai",
                sourceSHA256=SOURCE, train=len(train), test=len(test),
                versions=dict(python=platform.python_version(), numpy=np.__version__,
                              sklearn=sklearn.__version__), rows=rows, sensitivity=extra)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, default=MODELS, help="Directory with series.json and predictions.json")
    parser.add_argument("--out", type=Path, default=Path("recomputed.json"))
    args = parser.parse_args()
    if args.out.exists() or not args.out.parent.is_dir():
        parser.error("Choose an unused output path in an existing directory")
    result = run(args.models)
    with args.out.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        f.write("\n")

