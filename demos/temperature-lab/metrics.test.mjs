import test from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "./metrics.mjs";

const trend = Array.from({ length: 192 }, (_, t) => (t - 70) / 10);
const leads = [1, 6, 12, 24];

test("every lead uses the same 144 targets and six complete target days", () => {
  for (const h of leads) {
    const full = evaluate(trend, h).rows;
    assert.equal(full.length, 144);
    assert.equal(full[0].t, 48);
    assert.equal(full.at(-1).t, 191);
    for (let day = 1; day <= 6; day++) {
      assert.deepEqual(evaluate(trend, h, day).rows, full.slice((day - 1) * 24, day * 24));
    }
  }
});

test("linear warming gives negative signed errors, even across midnight", () => {
  for (const h of leads) {
    const result = evaluate(trend, h, 2);
    assert.deepEqual(result.rows[0], {
      t: 72, actual: 0.2, persistence: trend[72 - h], yesterday: trend[48]
    });
    assert.deepEqual(result.persistence, { mae: h / 10, rmse: h / 10, bias: -h / 10 });
    assert.deepEqual(result.yesterday, { mae: 2.4, rmse: 2.4, bias: -2.4 });
  }
});

test("repeated diurnal cycle makes the previous-day baseline exact", () => {
  const periodic = trend.map((_, t) => t % 24);
  const { persistence, yesterday } = evaluate(periodic, 6);
  assert.ok(persistence.mae > 0);
  assert.deepEqual(yesterday, { mae: 0, rmse: 0, bias: 0 });
});

test("24-hour forecasts coincide point by point", () => {
  const result = evaluate(trend, 24);
  assert.deepEqual(result.persistence, result.yesterday);
  assert.ok(result.rows.every(r => r.persistence === r.yesterday));
});

test("opposite errors cancel in bias, while MAE and RMSE remain positive", () => {
  const spike = Array(192).fill(0);
  spike[50] = 12;
  const { persistence } = evaluate(spike, 1, 1);
  assert.equal(persistence.bias, 0);
  assert.equal(persistence.mae, 1);
  assert.ok(Math.abs(persistence.rmse - Math.sqrt(12)) < 1e-12);
});

test("observations after the issue time cannot change that forecast", () => {
  for (const h of leads) {
    const modified = trend.map((v, t) => t > 48 - h ? v + 20 : v);
    const a = evaluate(trend, h).rows[0];
    const b = evaluate(modified, h).rows[0];
    assert.notEqual(a.actual, b.actual);
    assert.equal(a.persistence, b.persistence);
    assert.equal(a.yesterday, b.yesterday);
  }
});

test("reject gaps, non-finite values and nonnumeric data", () => {
  for (const input of [null, [], trend.slice(1), trend.concat([9])]) {
    assert.throws(() => evaluate(input, 6), /192/);
  }
  for (const bad of [null, NaN, Infinity, undefined, false, "2.3"]) {
    const series = [...trend];
    series[61] = bad;
    assert.throws(() => evaluate(series, 6), /hour 61/);
  }
  const sparse = [...trend];
  delete sparse[22];
  assert.throws(() => evaluate(sparse, 1), /hour 22/);
});

test("reject unsupported leads and days", () => {
  for (const h of [0, 2, 25, "6", NaN]) assert.throws(() => evaluate(trend, h), /Horizon/);
  for (const d of [-1, 7, 1.5, "1", null]) assert.throws(() => evaluate(trend, 1, d), /Day/);
});
