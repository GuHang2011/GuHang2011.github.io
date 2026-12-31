// Relative UTC indices represent local wall-clock hours, independent of browser timezone.
const origin = Date.UTC(2021, 11, 31);
const index = year => (Date.UTC(year, 0, 1) - origin) / 3600000;
const sum = a => a.reduce((s, x) => s + x, 0);
export const bands = ["0", "0.1–0.9", "1.0–2.9", "3.0–9.9", "≥ 10"];
export const alert = (row, threshold) => row.bin.yes * 100 >= threshold * row.bin.n;
export const outcome = (row, threshold) =>
  alert(row, threshold) ? (row.event ? "hit" : "false") : (row.event ? "miss" : "correct");

export function prepare({start, source, values}) {
  if (start !== "2021-12-31T00:00" || source?.unit !== "0.1 mm" || source.stepHours !== 1 ||
      source.timezone !== "Asia/Shanghai" || source.variable !== "precipitation" ||
      !Array.isArray(values) || values.length !== 26352 ||
      values.some(x => !Number.isSafeInteger(x) || x < 0)) throw Error("Invalid hourly data");
  const bins = bands.map(label => ({label, n:0, yes:0, test:0, observed:0}));
  const rows = [];
  for (let i = index(2022); i < index(2025); i += 6) {
    const past = sum(values.slice(i-5, i+1));
    const bin = bins[[1, 10, 30, 100].filter(cut => past >= cut).length];
    const cumulative = [0];
    for (const mm10 of values.slice(i+1, i+7)) cumulative.push(cumulative.at(-1) + mm10);
    const event = cumulative[6] >= 10;
    if (i < index(2024)) {
      bin.n++;
      if (event) bin.yes++;
    } else {
      bin.test++;
      if (event) bin.observed++;
      const stamp = new Date(origin+i*3600000).toISOString();
      rows.push({date:stamp.slice(0,10), hour:stamp.slice(11,13), past, bin, cumulative, event});
    }
  }
  if (bins.some(x => !x.n) || rows.length !== 1464) throw Error("Incomplete sample");
  return {bins, rows};
}

export function score(rows, threshold) {
  const counts = {hit:0, false:0, miss:0, correct:0};
  for (const row of rows) counts[outcome(row, threshold)]++;
  return counts;
}

export function csv(rows, threshold) {
  const header = "issue_utc8,past6_mm,fit_events,fit_n,probability,threshold_pct,alert,next6_mm,event,outcome";
  const lines = rows.map(row => [
    row.date+"T"+row.hour+":00+08:00", (row.past/10).toFixed(1), row.bin.yes, row.bin.n,
    (row.bin.yes/row.bin.n).toFixed(9), threshold, Number(alert(row, threshold)),
    (row.cumulative[6]/10).toFixed(1), Number(row.event), outcome(row, threshold)
  ].join(","));
  return [header,...lines].join("\r\n")+"\r\n";
}
