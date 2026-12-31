import {prepare, score, outcome, alert as triggered, csv} from "./model.mjs";

const $ = id => document.getElementById(id);
const t = (zh,en) => document.documentElement.lang.startsWith("zh") ? zh : en;
const pct = (n, d) => d ? (n * 100 / d).toFixed(1) + "%" : "—";
const mm = x => (x/10).toFixed(1);
const keys = ["a","b"];
const presets = [...document.querySelectorAll("[data-cut]")];
const defaults = {a:"2024-04-23", b:"2024-04-26"};
let rows, bins, base, cut, pair;

function lookup(date, hour) {
  return rows.find(row => row.date === date && row.hour === hour.padStart(2,"0"));
}
function readURL() {
  const q = new URL(location.href).searchParams;
  const v = q.get("threshold");
  cut = /^\d{1,3}$/.test(v) && +v<=100 ? +v : 10;
  const a = lookup(q.get("date"),q.get("hour")||"12") || lookup(defaults.a,"12");
  const other = a.date === defaults.b ? defaults.a : defaults.b;
  pair = {a, b:lookup(q.get("compare"),q.get("at")||"12") || lookup(other,"12")};
  paint();
}
function save(push=false) {
  const url = new URL(location.href);
  const params = {threshold:cut,date:pair.a.date,hour:pair.a.hour,compare:pair.b.date,at:pair.b.hour};
  for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
  if (url.href === location.href) return;
  try { history[push?"pushState":"replaceState"](null,"",url); } catch { /* The controls also work without history. */ }
}
function report() {
  $("threshold").value = cut;
  $("pct").textContent = cut+"%";
  $("threshold").setAttribute("aria-valuetext",cut+"%");
  presets.forEach(b=>b.setAttribute("aria-pressed",String(+b.dataset.cut === cut)));
  const {hit,miss,false:fa} = score(rows,cut);
  const total = hit+fa, change = total-base.hit-base.false;
  $("recall").textContent = t("命中率 ","Recall ")+pct(hit,hit+miss);
  $("precision").textContent = t("提醒准确率 ","Precision ")+pct(hit,total);
  $("hits").textContent = t("命中 ","Hits ")+hit;
  $("misses").textContent = t("漏报 ","Misses ")+miss;
  $("detected").textContent = t("命中 ","Hits ")+hit;
  $("false").textContent = t("虚警 ","False alarms ")+fa;
  $("recall-bar").style.width = pct(hit, hit+miss);
  $("precision-bar").style.width = total ? pct(hit,total) : "0";
  $("precision-bar").parentElement.classList.toggle("empty",!total);
  const m = Math.abs(miss-base.miss), f = Math.abs(fa-base.false);
  const line = change > 0 ?
    t(`比 30% 多发 ${change} 次提醒，少漏报 ${m} 次，多了 ${f} 次虚警。`,
      `Compared with 30%, ${change} extra alerts caught ${m} more events and added ${f} false alarms.`) :
    change < 0 ?
    t(`比 30% 少发 ${-change} 次提醒，多漏报 ${m} 次，少了 ${f} 次虚警。`,
      `Compared with 30%, ${-change} fewer alerts missed ${m} more events and avoided ${f} false alarms.`) :
    t("与 30% 时的结果相同。只要过去 6 小时达到 1 毫米，就发提醒。",
      "Same decisions as at 30%. An alert fires whenever the previous six hours reached 1 mm.");
  $("delta").textContent = t(`全年提醒 ${total} 次。`,`${total} alerts. `)+line;
  for (const [i,row] of [...$("bands").tBodies[0].rows].entries()) {
    const bin = bins[i], yes = triggered({bin},cut);
    row.cells[3].textContent = yes ? t("是","Yes") : t("否","No");
    row.classList.toggle("on",yes);
  }
}
function addRows(table, data, withHeader=false) {
  table.replaceChildren();
  data.forEach((cells,i)=>{
    const row = table.insertRow();
    cells.forEach((value,j)=>{
      const top = withHeader && i === 0;
      const cell = document.createElement(top || j===0 ? "th" : "td");
      if (cell.tagName==="TH") cell.scope = top ? "col" : "row";
      cell.textContent = value;
      row.append(cell);
    });
  });
}
function samples() {
  const names = {hit:t("命中","Hit"),miss:t("漏报","Miss"),false:t("虚警","False alarm"),correct:t("正确排除","Correct negative")};
  for (const key of keys) {
    const r = pair[key], result = outcome(r,cut);
    $("date-"+key).value = r.date;
    $("hour-"+key).value = r.hour;
    $("key-"+key).textContent = key.toUpperCase()+" · "+r.date.slice(5).replace("-","/")+" "+r.hour+":00";
    $("result-"+key).textContent = names[result];
    $("result-"+key).className = result;
    const past = mm(r.past), p = (100*r.bin.yes/r.bin.n).toFixed(2), actual = mm(r.cumulative[6]);
    $("stats-"+key).textContent = t(`此前 ${past} mm　达标概率 ${p}%　随后 ${actual} mm`,
      `Prior ${past} mm · Estimate ${p}% · Next ${actual} mm`);
  }
  const {a,b} = pair;
  const rate = bin => bin.yes+"/"+bin.n;
  $("why").textContent = a===b ? t("两个起报时刻相同，曲线重合。","The two issue times are identical.") :
    a.bin===b.bin ? t(`两次都落在同一组，历史上有 ${a.bin.n} 次，其中 ${a.bin.yes} 次随后达标。规则对两次给出相同的提醒决定。`,
                       `Both use the same group. Its ${a.bin.yes} events in ${a.bin.n} windows lead to the same alert decision for A and B.`) :
      t(`A 和 B 落在不同组。两组的历史达标次数分别为 ${rate(a.bin)} 和 ${rate(b.bin)}。`,
        `The two windows fall in different groups. Historical event counts were ${rate(a.bin)} for A and ${rate(b.bin)} for B.`);
  addRows($("hours"),[[t("时距","Lead"),"A","B"],...a.cumulative.map((n,i)=>["+"+i+" h",mm(n),mm(b.cumulative[i])])],true);
}
function plot() {
  const chart = $("trace"), w = Math.max(248, Math.round($("plot-area").clientWidth));
  const h = w<450 ? 195 : 242;
  const {a,b} = pair;
  const peak = Math.max(a.cumulative[6], b.cumulative[6], 20)/10;
  const step = [0.5,1,2,3,5,10,20,40,50,100].find(s=>s>=peak/4) || Math.ceil(peak/4);
  const max = step * 4;
  const x = i => 36+(w-56)*i/6, y = mm => h-30-(h-48)*mm/max;
  chart.setAttribute("viewBox",`0 0 ${w} ${h}`);
  chart.setAttribute("aria-label",t("从起报到第六小时的累计降水量，毫米。","Cumulative precipitation in mm from issue through hour six. ")+
    keys.map(k=>k.toUpperCase()+" "+pair[k].cumulative.map(mm).join(", ")).join(" / "));
  const parts = [];
  for (let i=0;i<=4;i++) {
    const yi = y(step*i);
    parts.push(`<path class="grid" d="M36,${yi} H${w-20}"/><text x="28" y="${yi+4}" text-anchor="end">${i*step}</text>`);
  }
  for (let i=0;i<=6;i++) parts.push(`<text x="${x(i)}" y="${h-5}" text-anchor="middle">${i ? "+"+i+"h" : "0h"}</text>`);
  parts.push(`<path class="limit" d="M36,${y(1)} H${w-20}"/>`);
  for (const key of keys) {
    const points = pair[key].cumulative.map((v,i)=>[x(i),y(v/10)]);
    const path = points.map(pt=>pt.join(",")).join(" ");
    const dots = points.map(([cx,cy])=> key==="a" ? `<circle cx="${cx}" cy="${cy}" r="4.7"/>` :
      `<rect x="${cx-3}" y="${cy-3}" width="6" height="6"/>`).join("");
    parts.push(`<g class="series-${key}"><polygon points="${path} ${x(6)},${y(0)}"/><polyline points="${path}"/>${dots}</g>`);
  }
  chart.innerHTML = parts.join("");
}
function paint() { report(); samples(); plot(); }

function setup(data) {
  ({rows,bins}=prepare(data));
  base=score(rows,30);
  addRows($("bands").tBodies[0],bins.map(b=>[b.label,b.yes+"/"+b.n,(b.yes*100/b.n).toFixed(2)+"%",""]));
  $("lab").hidden=false;
  readURL();
  $("threshold").addEventListener("input",e=>{
    cut=Number(e.target.value);report();samples();
    if(!e.target.matches(":active")) save();
  });
  $("threshold").addEventListener("change",()=>save());
  presets.forEach(b=>b.addEventListener("click",()=>{
    cut=Number(b.dataset.cut);report();samples();save(true);
  }));
  for (const key of keys) {
    const day=$("date-"+key), hour=$("hour-"+key);
    function update() {
      const row=day.validity.valid && lookup(day.value,hour.value);
      if (!row) return;
      pair[key]=row;
      samples();plot();save(true);
    }
    day.addEventListener("change",update);
    day.addEventListener("blur",()=>{day.value=pair[key].date;});
    hour.addEventListener("change",update);
  }
  $("reset").onclick=()=>{
    pair={a:lookup(defaults.a,"12"),b:lookup(defaults.b,"12")};
    cut=10;paint();save(true);
  };
  $("csv").onclick=()=>{
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([csv(rows,cut)],{type:"text/csv;charset=utf-8"}));
    link.download="nanjing-2024-"+cut+"pct.csv";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),15000);
  };
  addEventListener("popstate",readURL);
  document.addEventListener("portfolio-language-change",paint);
  new ResizeObserver(plot).observe($("plot-area"));
}
async function load(){
  $("loading").hidden=false;
  $("error").hidden=true;
  try {
    const res=await fetch("data.json");
    if(!res.ok) throw Error("HTTP "+res.status);
    setup(await res.json());
  } catch(err) {
    $("error").hidden=false;
    $("lab").hidden=true;
    console.error(err);
  } finally {
    $("loading").hidden=true;
  }
}
$("retry").onclick=load;
load();
