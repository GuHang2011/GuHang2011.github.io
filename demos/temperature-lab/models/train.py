"""Six-hour temperature hindcasts. Run with Python and requirements.txt."""
import argparse
import copy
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
from sklearn.linear_model import LinearRegression
import torch
from torch import nn

ROOT = Path(__file__).resolve().parent
LEAD, HISTORY, SEED = 6, 24, 42
JAN, FEB, END = 365 * 24, 396 * 24, 420 * 24


def windows(temperatures, targets):
    """Rows are oldest first, ending at issue time. No future inputs."""
    at = targets[:, None] - LEAD - np.arange(HISTORY - 1, -1, -1)
    if at.min() < 0 or targets.max() >= len(temperatures):
        raise ValueError("Outside the available history")
    angle = 2 * np.pi * (at % 24) / 24
    return np.stack([temperatures[at], np.sin(angle), np.cos(angle)], axis=-1)


def split():
    # Leave six unused target hours before validation and before test.
    return (np.arange(HISTORY + LEAD - 1, JAN - LEAD),
            np.arange(JAN, FEB - LEAD), np.arange(FEB, END))


class Change(nn.Module):
    def __init__(self):
        super().__init__()
        self.sequence = nn.LSTM(input_size=3, hidden_size=24, batch_first=True)
        self.head = nn.Linear(24, 1)

    def forward(self, x):
        # [batch, 24, 3] -> six-hour temperature change in degrees Celsius
        output, _ = self.sequence(x)
        return self.head(output[:, -1, :]).squeeze(-1)


def fit_sequence(x, y, valid_x, valid_y):
    model = Change()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.004)
    best, checkpoint, losses = float("inf"), None, []
    for epoch in range(1, 31):
        model.train()
        for ids in torch.randperm(len(y)).split(128):
            optimizer.zero_grad(set_to_none=True)
            loss = nn.functional.mse_loss(model(x[ids]), y[ids])
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
        model.eval()
        with torch.no_grad():
            mae = (model(valid_x) - valid_y).abs().mean().item()
        if not np.isfinite(mae):
            raise ValueError("Nonfinite validation result")
        losses.append(mae)
        if mae < best:
            best, checkpoint = mae, copy.deepcopy(model.state_dict())
        print(f"epoch {epoch:02d}  validation MAE = {mae:.6f}")
    model.load_state_dict(checkpoint)
    return model.eval(), losses


def table(x):
    # All 24 temperatures plus the issue-hour cycle. Earlier clock phases
    # are deterministic rotations of this phase, so omit redundant columns.
    return np.column_stack((x[:, :, 0], x[:, -1, 1:]))


def run():
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    raw = (ROOT / "series.json").read_bytes()
    meta = json.loads(raw)
    values = np.asarray(meta["temperatures"], dtype=np.float64)
    if (meta["start"] != "2023-01-01T00:00" or meta["timezone"] != "Asia/Shanghai"
            or meta["stepHours"] != 1 or meta["unit"] != "°C"
            or values.shape != (END,) or not np.isfinite(values).all()):
        raise ValueError("Expected 420 complete days of hourly 2m temperature")
    train, valid, test = split()
    # Statistics use training inputs only. At inference each new origin
    # can use the latest reanalysis value (idealized zero reporting delay).
    history = values[:train[-1] - LEAD + 1]
    mean, sd = history.mean(), history.std()

    def features(targets):
        x = windows(values, targets)
        x[:, :, 0] = (x[:, :, 0] - mean) / sd
        return x

    def changes(targets):
        return values[targets] - values[targets - LEAD]

    def tensor(a):
        return torch.as_tensor(a, dtype=torch.float32)

    x, y = features(train), changes(train)
    linear = LinearRegression().fit(table(x), y)
    forest = RandomForestRegressor(n_estimators=100, min_samples_leaf=5,
                                   random_state=SEED, n_jobs=1).fit(table(x), y)
    net, curve = fit_sequence(tensor(x), tensor(y), tensor(features(valid)), tensor(changes(valid)))
    # The test inputs enter only after all parameters have been chosen.
    future = features(test)
    with torch.inference_mode():
        delta = net(tensor(future)).numpy()
    issue = values[test - LEAD]
    columns = dict(actual=values[test], persistence=issue, yesterday=values[test - 24],
                   linear=issue + linear.predict(table(future)),
                   forest=issue + forest.predict(table(future)), lstm=issue + delta)
    rows = [dict(time=f"2024-02-{i//24+1:02d}T{i%24:02d}:00",
                 **{key: round(float(a[i]), 6) for key, a in columns.items()})
            for i in range(len(test))]
    result = dict(lead=LEAD, history=HISTORY, seed=SEED, timezone=meta["timezone"],
                  sourceSHA256=hashlib.sha256(raw).hexdigest(),
                  counts=dict(train=len(train), validation=len(valid), test=len(test)),
                  epoch=int(np.argmin(curve)) + 1, validationMAE=curve,
                  versions=dict(python=platform.python_version(), numpy=np.__version__,
                                sklearn=sklearn.__version__, torch=str(torch.__version__)),
                  rows=rows)
    print(result["counts"], "selected epoch", result["epoch"])
    for name, a in list(columns.items())[1:]:
        e = a - columns["actual"]
        print(f"{name:12s} MAE {np.abs(e).mean():.6f} RMSE {np.sqrt((e**2).mean()):.6f}")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("recomputed.json"))
    path = parser.parse_args().out
    if path.exists():
        parser.error("Choose a new output path to preserve previous runs")
    results = run()
    with path.open("x", encoding="utf-8", newline="\n") as f:
        json.dump(results, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        f.write("\n")
