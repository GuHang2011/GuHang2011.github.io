const $ = id => document.getElementById(id);
const tr = (zh, en) => document.documentElement.lang.startsWith("zh") ? zh : en;
const keys = ["persistence", "yesterday", "linear", "forest", "lstm"];
const names = () => ({
  actual: tr("参考气温", "ERA5"), persistence: tr("持续法", "Persistence"),
  yesterday: tr("昨日同期", "Yesterday"), linear: tr("线性回归", "Linear regression"),
  forest: tr("随机森林", "Random forest"), lstm: "LSTM"
});
const num = (n, digits = 2) => n.toLocaleString("en-US", {
  minimumFractionDigits: digits, maximumFractionDigits: digits
}).replace("-", "−");
const pad = n => String(n).padStart(2,"0");
const label = r => r.time.slice(5).replace("T"," ").replace("-","/");
let rows, sample, model, day, hour, chart, observer;
const seriesKeys = () => ["actual",model,"persistence"];

function stats(group, k) {
  const errors = group.map(row => row[k] - row.actual);
  return {
    k, mae: errors.reduce((a,e) => a + Math.abs(e), 0) / group.length,
    rmse: Math.sqrt(errors.reduce((a,e) => a + e * e, 0) / group.length)
  };
}
function restore() {
  const q = new URL(location.href).searchParams;
  const number = (key, max, fallback) => {
    const v = q.get(key);
    return /^\d+$/.test(v) && Number(v) <= max ? Number(v) : fallback;
  };
  model = keys.slice(1).includes(q.get("model")) ? q.get("model") : "forest";
  day = number("day",24,15);
  hour = number("hour",day ? 23 : rows.length - 1,day ? 10 : 346);
  render();
}
function remember(push) {
  const url = new URL(location.href);
  for (const [key,v] of Object.entries({day,model,hour})) url.searchParams.set(key,v);
  if (url.href === location.href) return;
  try { history[push ? "pushState" : "replaceState"](history.state,"",url); }
  catch { /* The controls still work without history. */ }
}
function choose(next) {
  if (day === next) return;
  hour = next ? hour % 24 : (day - 1) * 24 + hour;
  day = next;
  render();
  remember(true);
}

function renderStrip() {
  const gains = [];
  for (let j=0; j<24; j++) {
    const group = rows.slice(24*j,24*j+24);
    gains.push(stats(group,"persistence").mae - stats(group,model).mae);
  }
  const win = gains.filter(v=>v>0).length;
  const scale = Math.min(42 / Math.max(...gains, 0.1), 25 / Math.max(...gains.map(v=>-v), 0.1));
  const summary = (d, v) => {
    const delta = num(Math.abs(v),3) + " °C";
    return tr(`2 月 ${d} 日 · MAE 比持续法${v>0?"低":"高"} ${delta}`,
              `${d} Feb · MAE ${delta} ${v>0?"below":"above"} persistence`);
  };
  Array.from($("days").children).forEach((el,j) => {
    const gain = gains[j];
    el.className = gain>0 ? "win":"loss";
    el.style.setProperty("--bar",Math.max(1,Math.abs(gain)*scale)+"px");
    el.setAttribute("aria-pressed",String(day===j+1));
    el.title = summary(j+1,gain);
    el.setAttribute("aria-label",el.title);
  });
  $("all").setAttribute("aria-pressed",String(!day));
  $("day-note").textContent = day ? summary(day,gains[day-1]) : tr("2 月 1–24 日 · 共 576 次预报","1–24 Feb · 576 forecasts");
  $("daily-summary").innerHTML = `<strong class="win">${tr("比持续法更准","Lower MAE")} · ${win}${tr(" 天"," days")}</strong>
    <strong class="loss">${tr("比持续法更差","Higher MAE")} · ${24-win}${tr(" 天"," days")}</strong>`;
}
function draw() {
  if (!chart) return;
  const css = getComputedStyle(document.documentElement);
  const color = key => css.getPropertyValue("--"+key).trim();
  const theme = [color("ink"),color("actual"),color("yday")];
  const narrow = $("graph").clientWidth<480;
  const times = sample.map(r => Date.parse(r.time + "+08:00"));
  const asLabel = (ms, axis=false) => {
    const local = new Date(ms+28800000).toISOString();
    if (axis) return day ? local.slice(11,16) : local.slice(5,10).replace("-","/");
    return local.slice(5,16).replace("T"," ").replace("-","/");
  };
  chart.setOption({
    animation: false, darkMode: document.documentElement.dataset.readerTheme === "dark",
    useUTC: true, textStyle:{fontFamily:'"Portfolio Plex","Portfolio Han","Microsoft YaHei",sans-serif'},
    grid:{left:38,right:22,top:21,bottom:32,outerBoundsMode:"none"},
    tooltip:{trigger:"axis",confine:true,renderMode:"richText",backgroundColor:color("paper"),
      borderColor:color("rule"),textStyle:{color:color("ink"),fontSize:13},
      formatter: data => [asLabel(data[0].value[0]), ...data.map(item =>
        item.marker + " " + item.seriesName + "  " + num(item.value[1]) + " °C")].join("\n")},
    xAxis:{type:"time",min:times[0],max:times.at(-1),splitNumber:narrow?4:7,
      axisTick:{show:false},axisLine:{lineStyle:{color:color("rule")}},
      axisLabel:{hideOverlap:true,color:color("sub"),formatter:v=>asLabel(v,true)}},
    yAxis:{type:"value",scale:true,splitNumber:5,axisLabel:{color:color("sub"),formatter:"{value}°"},
      splitLine:{lineStyle:{color:color("rule")}}},
    series:seriesKeys().map((key,i) => ({
      id:key,type:"line",name:names()[key],showSymbol:false,symbol:"circle",symbolSize:7,
      data:sample.map((row,j)=>[times[j],row[key]]),
      itemStyle:{color:theme[i]},lineStyle:{width:i===0?2.6:2.2,type:["solid","dotted","dashed"][i]},
      markLine:i===0?marker():undefined
    }))
  }, {notMerge:true});
}
function marker() {
  return {silent:true,symbol:"none",label:{show:false},
    lineStyle:{type:"dashed",color:getComputedStyle(document.documentElement).getPropertyValue("--sub").trim()},
    data:[{xAxis:Date.parse(sample[hour].time+"+08:00")}]};
}
function inspect(next, move=true) {
  hour = next;
  const r=sample[hour], name=names()[model];
  $("hour").value=hour;
  $("time").textContent=label(r);
  const error=r[model]-r.actual;
  const miss = Math.abs(error)<0.005 ? tr("误差小于 0.005 °C","within 0.005 °C")
    : tr(`偏${error>0?"高":"低"} ${num(Math.abs(error))} °C`,`${num(Math.abs(error))} °C too ${error>0?"warm":"cold"}`);
  $("point").textContent=tr(
    `参考气温 ${num(r.actual)} °C，持续法 ${num(r.persistence)} °C。${name}预报 ${num(r[model])} °C，${miss}。`,
    `ERA5 was ${num(r.actual)} °C. Persistence gave ${num(r.persistence)} °C. ${name} gave ${num(r[model])} °C, ${miss}.`);
  $("hour").setAttribute("aria-valuetext",label(r)+" "+$("point").textContent);
  if (chart && move) chart.setOption({series:[{id:"actual",markLine:marker()}]});
}
function render() {
  sample = day ? rows.slice((day-1)*24,day*24) : rows;
  const date = day ? tr(`2 月 ${day} 日`, `${day} Feb`) : tr("2 月 1–24 日","1–24 Feb");
  $("model").value=model;
  $("date").textContent=date+tr(" · 逐小时气温"," · Hourly °C");
  $("model-name").textContent=names()[model];
  $("hour").max=sample.length-1;
  $("count").textContent=sample.length+tr(" 个时刻 · °C"," hours · °C");
  $("score-title").textContent=day ? tr("当日误差","Daily errors") : tr("全时段误差","Overall errors");
  const scores=keys.map(k=>stats(sample,k)).sort((a,b)=>a.mae-b.mae);
  $("scores").innerHTML=scores.map(s=>`<tr data-key="${s.k}" class="${s.k===model?"selected":""}">
    <th scope="row">${names()[s.k]}</th><td>${num(s.mae,3)}</td><td>${num(s.rmse,3)}</td></tr>`).join("");
  renderStrip();
  draw();
  inspect(hour,false);
}
function download() {
  const columns=["actual",...keys];
  const csv=["target_UTC+8,"+columns.map(k=>k+"_C").join(","),
    ...sample.map(r => [r.time,...columns.map(k=>r[k])].join(","))];
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv.join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="nanjing-6h-202402"+(day?pad(day):"01-24")+".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

async function mountChart() {
  try {
    const {init} = await import("./vendor/echarts.mjs");
    chart = init($("graph"),null,{renderer:"svg"});
    draw();
    chart.getZr().on("click",e=>{
      const xy=[e.offsetX,e.offsetY];
      if (!chart.containPixel({gridIndex:0},xy)) return;
      const ms=chart.convertFromPixel({xAxisIndex:0},xy[0]);
      const i=Math.round((ms-Date.parse(sample[0].time+"+08:00"))/3600000);
      if(i>=0 && i<sample.length) { inspect(i); remember(false); }
    });
    observer = new ResizeObserver(()=>{chart.resize();draw();});
    observer.observe($("graph"));
    const palette = new MutationObserver(draw);
    palette.observe(document.documentElement,{attributes:true,attributeFilter:["data-reader-theme"]});
    window.addEventListener("pagehide",event=>{
      if (!event.persisted) { observer.disconnect();palette.disconnect();chart.dispose(); }
    });
  } catch (e) {
    chart?.dispose();
    chart=null;
    $("graph").hidden=true;
    $("fallback").hidden=false;
    console.warn("Chart unavailable",e);
  }
}
async function boot() {
  const response=await fetch("predictions.json");
  if (!response.ok) throw new Error("Missing forecasts");
  const result=await response.json();
  rows=result.rows;
  if (result.lead!==6 || !Array.isArray(rows) || rows.length!==576 ||
      rows.some((r,i)=>r.time!==`2024-02-${pad(1+Math.floor(i/24))}T${pad(i%24)}:00`
          || ["actual",...keys].some(k=>!Number.isFinite(r[k])))) throw new Error("Invalid forecast series");
  for(let d=1;d<=24;d++) {
    const button=document.createElement("button");
    button.textContent=pad(d);
    button.onclick=()=>choose(d);
    $("days").append(button);
  }
  $("loading").hidden=true;
  $("experiment").hidden=false;
  restore();
  $("all").onclick=()=>choose(0);
  $("model").onchange=e=>{model=e.target.value;render();remember(true);};
  $("hour").oninput=e=>{inspect(+e.target.value);remember(false);};
  $("peak").onclick=()=>{
    const err=r=>Math.abs(r[model]-r.actual);
    const peak=sample.reduce((a,b)=>err(a)>=err(b)?a:b);
    const i=rows.indexOf(peak);
    day=Math.floor(i/24)+1;
    hour=i%24;
    render();remember(true);
    $("hour").focus();
  };
  $("csv").onclick=download;
  document.addEventListener("portfolio-language-change",render);
  window.addEventListener("popstate",restore);
  mountChart();
}
$("retry").onclick=()=>location.reload();
boot().catch(e=>{
  $("error").hidden=false;
  $("loading").hidden=$("experiment").hidden=true;
  console.error(e);
});
