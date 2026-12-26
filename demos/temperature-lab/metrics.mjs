// Eight days beginning at local midnight, with one record per hour.
const HOURS = 24;
const HISTORY = 2 * HOURS;
const DAYS = 6;
const LEADS = [1, 6, 12, 24];

function score(rows, method) {
  let absolute = 0, squared = 0, signed = 0;
  for (const row of rows) {
    // Work in tenths of a degree to keep the source precision during summation.
    const error = row[method] * 10 - row.actual * 10;
    absolute += Math.abs(error);
    squared += error * error;
    signed += error;
  }
  return {
    mae: absolute / rows.length / 10,
    rmse: Math.sqrt(squared / rows.length) / 10,
    bias: signed / rows.length / 10
  };
}

/** day 0 covers the full evaluation window. Days 1–6 select a target date. */
export function evaluate(temperatures, horizon, day = 0) {
  const length = HISTORY + DAYS * HOURS;
  if (!Array.isArray(temperatures) || temperatures.length !== length) {
    throw new RangeError("Expected 192 consecutive hourly temperatures.");
  }
  for (let i = 0; i < length; i++) {
    if (!Number.isFinite(temperatures[i])) {
      throw new TypeError("Missing or invalid temperature at hour " + i);
    }
  }
  if (!LEADS.includes(horizon)) throw new RangeError("Horizon must be 1, 6, 12 or 24 hours.");
  if (!Number.isInteger(day) || day < 0 || day > DAYS) {
    throw new RangeError("Day must be 0 (all) or 1–6.");
  }

  const start = day === 0 ? HISTORY : HISTORY + (day - 1) * HOURS;
  const end = day === 0 ? length : start + HOURS;
  const rows = [];
  for (let t = start; t < end; t++) {
    // Retrospective exercise: assume zero delay at the forecast origin t − horizon.
    rows.push({
      t,
      actual: temperatures[t],
      persistence: temperatures[t - horizon],
      yesterday: temperatures[t - HOURS]
    });
  }
  return { rows, persistence: score(rows, "persistence"), yesterday: score(rows, "yesterday") };
}
