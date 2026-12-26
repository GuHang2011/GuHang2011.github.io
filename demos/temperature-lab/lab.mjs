import { evaluate } from "./metrics.mjs";

const $ = id => document.getElementById(id);
const tr = (zh, en) => document.documentElement.lang.startsWith("zh") ? zh : en;
const methods = ["persistence", "yesterday"];
const lines = ["actual", ...methods];
const buttons = [...document.querySelectorAll("[data-h]")];
const plot = $("plot");
const names = () => [tr("持续法", "Persistence"), tr("昨日同期", "Yesterday")];
const fixed = (value, digits) => value.toLocaleString("en-US", {
  minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false
}).replace("-", "−");
const signed = (value, digits) => (value > 0 ? "+" : "") + fixed(value, digits);
let data, h, day, index, result, x, y;

// Treat timestamps as local wall-clock labels, independent of the visitor's time zone.
function stamp(t) {
  return new Date(Date.parse(data.start + "Z") + t * 3600000).toISOString().slice(0, 16).replace("T", " ");
}
function label(t) { return stamp(t).slice(5).replace("-", "/"); }

function restore() {
  const params = new URL(location.href).searchParams;
  const read = (key, fallback, valid) => {
    const s = params.get(key);
    return /^\d+$/.test(s) && valid(Number(s)) ? Number(s) : fallback;
  };
  h = read("h", 6, n => buttons.some(b => Number(b.dataset.h) === n));
  day = read("day", 5, n => n <= 6);
  index = read("hour", 15, n => n < (day ? 24 : 144));
  refresh();
}

function save(push = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({ h, day, hour: index })) url.searchParams.set(key, value);
  if (url.href === location.href) return;
  try { history[push ? "pushState" : "replaceState"](history.state, "", url); }
  catch { /* The lab still works without history. */ }
}

function inspect(next) {
  index = Math.max(0, Math.min(result.rows.length - 1, next));
  const row = result.rows[index];
  $("hour").value = index;
  $("timestamp").textContent = label(row.t);
  const spoken = [label(row.t)];
  lines.forEach((key, i) => {
    const t = row.t - [0, h, 24][i];
    $(key).textContent = fixed(row[key], 1) + " °C";
    $(key + "-time").textContent = label(t);
    const dot = $("dot-" + key);
    dot.setAttribute("cx", x(index));
    dot.setAttribute("cy", y(row[key]));
    spoken.push([tr("参考气温","Reference"), ...names()][i] + " " + $(key).textContent);
  });
  $("hour").setAttribute("aria-valuetext", spoken.join(", "));
  $("guide").setAttribute("x1", x(index));
  $("guide").setAttribute("x2", x(index));
}

function draw() {
  const width = plot.clientWidth, height = plot.clientHeight;
  const left = 34, right = width - 16, top = 27, bottom = height - 29;
  const rows = result.rows;
  const values = rows.flatMap(r => lines.map(k => r[k]));
  const min = Math.min(...values), max = Math.max(...values);
  const step = [0.2, 0.5, 1, 2, 4, 5, 10].find(s => (max - min) / s <= 5.5);
  const low = Math.floor(min / step) * step, high = Math.ceil(max / step) * step;
  x = i => left + (right - left) * i / (rows.length - 1);
  y = v => bottom - (bottom - top) * (v - low) / (high - low || 1);
  const nodes = [];
  if (day === 5 && h === 6) {
    nodes.push(`<rect x="${x(9.5)}" y="${top-6}" width="${x(15.5)-x(9.5)}" height="${bottom-top+6}" fill="var(--wash)"/>
      <text class="annotation" x="${x(12.5)}" y="14" text-anchor="middle">10:00 – 15:00</text>`);
  }
  for (let i = 0; i <= Math.round((high-low) / step); i++) {
    const v = low + i * step, yy = y(v);
    nodes.push(`<path class="grid" d="M${left},${yy}H${right}"/>
      <text x="${left - 8}" y="${yy + 4}" text-anchor="end">${+v.toFixed(1)}</text>`);
  }
  const ticks = day ? (width < 450 ? [0,6,12,18,23] : [0,3,6,9,12,15,18,21,23]) : [0,24,48,72,96,120];
  for (const i of ticks) {
    const tick = day ? label(rows[i].t).slice(6) : label(rows[i].t).slice(0,5);
    nodes.push(`<text x="${x(i)}" y="${height-7}" text-anchor="middle">${tick}</text>`);
  }
  lines.forEach((key, j) => {
    const points = rows.map((r,i) => x(i).toFixed(2) + "," + y(r[key]).toFixed(2));
    const dash = ["none", "8 4", "2 4"][j];
    nodes.push(`<polyline class="track ${key}" stroke-dasharray="${dash}" points="${points.join(" ")}"/>`);
  });
  nodes.push(`<line class="guide" id="guide" y1="${top-4}" y2="${bottom}"/>`);
  for (const k of lines) nodes.push(`<circle id="dot-${k}" class="${k}" r="5"/>`);
  plot.innerHTML = nodes.join("");
  $("plot-desc").textContent = tr("横轴为目标时刻，纵轴为气温。使用下方滑块查看各时刻数值。", "Time on the horizontal axis and temperature on the vertical. Use the slider below for hourly values.");
  inspect(index);
}

function compare() {
  const { rows, persistence: a, yesterday: b } = result;
  $("count").textContent = rows.length + tr(" 个时刻　/　°C", " hours　/　°C");
  $("scores").innerHTML = methods.map((method, i) => {
    const cells = ["mae","rmse","bias"].map(key => {
      const v = result[method][key], isBias = key === "bias";
      const better = !isBias && v < result[methods[1-i]][key];
      return `<td class="${better ? "best" : ""}">${isBias ? signed(v,3) : fixed(v,3)}</td>`;
    });
    return `<tr class="${method}"><th scope="row">${names()[i]}</th>${cells.join("")}</tr>`;
  }).join("");
  const winner = k => a[k] === b[k] ? tr("两者相同","Tie") : names()[Number(b[k] < a[k])];
  let title, why;
  if (h === 24) {
    title = tr("两条预报线完全重合", "Both forecasts coincide");
    why = tr("提前 24 小时起报，起报时刻就是昨天同一时间。两种方法取的是同一个数，每个小时的误差也相同。", "At a 24-hour lead, the time of issue is exactly the same hour yesterday. Both methods copy the same value, so all hourly errors match.");
  } else if (day === 5 && h === 6) {
    title = tr("换个指标，排名就反了", "The ranking flips");
    why = tr("持续法的平均绝对误差更小。但在图中标出的 10 至 15 时，持续法误差的平方和占全天的 76%。大误差经平方后分量更重，昨日同期的均方根误差反而更小。", "Persistence has lower MAE. Yet 10 am to 3 pm accounts for 76% of its squared error. RMSE puts more weight on large misses, so yesterday’s temperatures win on RMSE.");
  } else {
    title = tr(`MAE 最低的是${winner("mae")}，RMSE 最低的是${winner("rmse")}。`, `Lowest MAE · ${winner("mae")} / Lowest RMSE · ${winner("rmse")}`);
    if (winner("mae") === winner("rmse")) title = tr(winner("mae") + "的两项误差都更小", winner("mae") + " wins on both metrics");
    const diff = r => r.persistence - r.actual;
    const peak = rows.reduce((best, row) => Math.abs(diff(row)) > Math.abs(diff(best)) ? row : best);
    why = tr(`持续法偏差最大的一次在 ${label(peak.t)}。提前 ${h} 小时的气温是 ${fixed(peak.persistence,1)} °C，目标时刻为 ${fixed(peak.actual,1)} °C，相差 ${fixed(Math.abs(diff(peak)),1)} °C。`,
      `The largest persistence miss was at ${label(peak.t)}. The temperature ${h} h earlier was ${fixed(peak.persistence,1)} °C against a reference of ${fixed(peak.actual,1)} °C, a gap of ${fixed(Math.abs(diff(peak)),1)} °C.`);
  }
  $("verdict").textContent = title;
  $("why").textContent = why;
}

function refresh() {
  result = evaluate(data.temperatures, h, day);
  $("day").value = day;
  buttons.forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.h) === h)));
  $("hour").max = result.rows.length - 1;
  compare();
  draw();
}

function download() {
  const csv = ["target_UTC+8,lead_h,issue_UTC+8,ERA5_C,persistence_C,yesterday_C,persistence_error_C,yesterday_error_C"];
  for (const r of result.rows) {
    csv.push([stamp(r.t), h, stamp(r.t-h), ...lines.map(k => r[k].toFixed(1)),
      ...methods.map(k => (r[k] - r.actual).toFixed(1))].join(","));
  }
  const link = document.createElement("a");
  link.download = `nanjing-era5-202402${day ? day+18 : "19-24"}-${h}h.csv`;
  link.href = URL.createObjectURL(new Blob([csv.join("\r\n")], { type:"text/csv;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function start() {
  const response = await fetch("data.json");
  if (!response.ok) throw new Error("Missing hourly series");
  data = await response.json();
  $("loading").hidden = true;
  $("lab").hidden = false;
  restore();
  buttons.forEach(b => b.addEventListener("click", () => {
    if (h === Number(b.dataset.h)) return;
    h = Number(b.dataset.h);
    refresh();
    save(true);
  }));
  $("day").addEventListener("change", () => {
    const next = Number($("day").value);
    index = next ? index % 24 : result.rows[index].t - 48;
    day = next;
    refresh();
    save(true);
  });
  $("hour").addEventListener("input", e => { inspect(+e.target.value); save(); });
  function pick(e) {
    const target = (e.clientX - plot.getBoundingClientRect().left - x(0)) / (x(1)-x(0));
    inspect(Math.round(target));
    save();
  }
  plot.addEventListener("pointerdown", pick);
  plot.addEventListener("pointermove", e => { if (e.buttons === 1) pick(e); });
  $("csv").addEventListener("click", download);
  new ResizeObserver(draw).observe(plot);
  document.addEventListener("portfolio-language-change", refresh);
  window.addEventListener("popstate", restore);
}

$("retry").addEventListener("click", () => location.reload());
start().catch(error => {
  console.error(error);
  $("lab").hidden = $("loading").hidden = true;
  $("error").hidden = false;
});
