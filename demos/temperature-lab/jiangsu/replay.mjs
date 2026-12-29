const $ = id => document.getElementById(id);
const zh = () => document.documentElement.lang.startsWith("zh");
const tr = (cn,en) => zh() ? cn : en;
const name = c => zh() ? c.zh : c.en;
const pad = n => String(n).padStart(2,"0");
const num = (x,p=2) => x.toLocaleString("en-US", {minimumFractionDigits:p,maximumFractionDigits:p}).replace("-","−");
const clock = i => "02/" + pad(1+Math.floor(i/24)) + " " + pad(i%24)+":00";
const fields = ["actual","forest","persistence"];
const names = () => [tr("参考气温","ERA5"),tr("随机森林","Forest"),tr("持续法","Persistence")];
const mean = values => values.reduce((s,v)=>s+v,0)/values.length;
const score = (a,k) => mean(a.map(r=>Math.abs(r[k]-r.actual)));
const bias = n => Math.abs(n)<0.005 ? tr("偏差小于 0.005 °C","within 0.005 °C")
  : tr(`偏${n>0?"高":"低"} ${num(Math.abs(n))} °C`,`${num(Math.abs(n))} °C too ${n>0?"warm":"cold"}`);
const dateLabel = d => d ? tr(`2 月 ${d} 日`,`${d} Feb`) : tr("2 月 1–24 日","1–24 Feb");
let cities, city, day, hour, sample, chart;
const selected = c => day ? c.rows.slice(24*(day-1),24*day) : c.rows;
const value = (k,c=document.documentElement) => getComputedStyle(c).getPropertyValue("--"+k).trim();

function unpack(data, predictions) {
  if (data.start !== "2024-01-30T00:00" || data.timezone !== "Asia/Shanghai" ||
      data.stepHours !== 1 || data.unit !== "°C" || data.cities.length !== 13 ||
      new Set(data.cities.map(c=>c.id)).size !== 13 || !data.cities.some(c=>c.id==="nanjing") ||
      predictions.start !== "2024-02-01T00:00" || predictions.timezone !== data.timezone ||
      predictions.lead !== 6) throw new Error("Unexpected sample");
  return data.cities.map(c=>{
    const values=c.temperatures, forecast=predictions.forecasts[c.id];
    if (values.length!==624 || forecast.length!==576 ||
        !values.every(Number.isFinite) || !forecast.every(Number.isFinite)) {
      throw new Error("Incomplete local series");
    }
    const rows=forecast.map((forest,i)=>({
      i, forest, actual:values[i+48], persistence:values[i+42], error:forest-values[i+48]
    }));
    return {...c,rows};
  }).sort((a,b)=>b.request[0]-a.request[0]);
}

function restore() {
  const params=new URL(location.href).searchParams;
  const read=(key,max,fallback)=>{
    const v=params.get(key);
    return /^\d+$/.test(v) && +v<=max ? +v : fallback;
  };
  city=cities.find(c=>c.id===params.get("city")) || cities.find(c=>c.id==="yangzhou");
  day=read("day",24,15);
  hour=read("hour",day?23:575,day?10:346);
  render();
}
function save(push=true) {
  const u=new URL(location.href);
  for (const [key,v] of Object.entries({city:city.id,day,hour})) u.searchParams.set(key,v);
  if (u.href===location.href) return;
  try {history[push?"pushState":"replaceState"](history.state,"",u);}
  catch { /* Local navigation still works without history. */ }
}
function selectDay(next) {
  if (next===day) return;
  hour=next ? hour%24 : sample[hour].i;
  day=next;
  render();save();
}

function makeMatrix() {
  for (const c of cities) {
    const button=document.createElement("button");
    button.className="place";
    button.dataset.city=c.id;
    button.innerHTML='<span class="station"></span><span class="cells" aria-hidden="true">'+
      '<span></span>'.repeat(24)+'</span><strong></strong>';
    c.button=button;
    c.cells=Array.from(button.querySelector(".cells").children);
    button.addEventListener("click",e=>{
      const index=c.cells.indexOf(e.target);
      city=c;
      if(index!==-1){
        if(day) hour=index;
        else {day=index+1;hour%=24;}
      }
      render();save();
    });
    button.addEventListener("keydown",e=>{
      if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const delta=["ArrowUp","ArrowLeft"].includes(e.key)?-1:1;
      if (["ArrowUp","ArrowDown"].includes(e.key)) {
        city=cities[(cities.indexOf(c)+delta+cities.length)%cities.length];
        city.button.focus();
      } else {
        city=c;
        hour=Math.max(0,Math.min(hour+delta,sample.length-1));
      }
      render();save(false);
    });
    $("matrix").append(button);
  }
}
function renderMatrix() {
  $("matrix-title").textContent=day?tr("逐小时预报偏差","Hourly errors"):tr("每日平均偏差","Mean daily bias");
  $("guide").textContent=day
    ? tr("每格一小时。点城市切换曲线，点色块定位时刻。","Each cell is an hour. Select a city or a specific hour.")
    : tr("每格一天。点色块展开当天，点城市看完整曲线。","Select a day to zoom in, or a city for its full series.");
  $("caption").textContent=tr("按纬度由北向南排列。偏差为预报减参考值，颜色在 ±8 °C 饱和。右列是所选时段的平均绝对误差（°C）。",
    "North to south. Forecast minus reference, colour capped at ±8 °C. MAE is the mean absolute error in °C over the selected hours.");
  $("ticks").innerHTML=[0,4,8,12,16,20].map(i=>
    `<span style="grid-column:${i+1}">${pad(day?i:i+1)}</span>`).join("");
  for (const c of cities) {
    const group=selected(c);
    c.mae=score(group,"forest");
    c.baseline=score(group,"persistence");
    c.button.querySelector(".station").textContent=name(c);
    c.button.querySelector("strong").textContent=num(c.mae);
    c.button.setAttribute("aria-label",name(c)+" · MAE "+num(c.mae,3)+" °C");
    c.button.setAttribute("aria-pressed",String(c===city));
    c.cells.forEach((cell,j)=>{
      const e=day?group[j].error:mean(group.slice(j*24,j*24+24).map(r=>r.error));
      const mix=Math.min(100,Math.abs(e)*12.5);
      cell.style.backgroundColor=`color-mix(in srgb, var(--${e>0?"warm":"cold"}) ${mix}%, var(--neutral))`;
      cell.title=name(c)+" · "+(day?clock(group[j].i):dateLabel(j+1))+" · "+bias(e);
    });
  }
  const other=cities.filter(c=>c.id!=="nanjing");
  const wins=other.filter(c=>c.mae<c.baseline).length;
  const m=num(mean(other.map(c=>c.mae)),3), b=num(mean(other.map(c=>c.baseline)),3);
  $("holdout").textContent=dateLabel(day)+tr(" · 南京以外的 12 处网格"," · 12 grids outside Nanjing");
  $("report").textContent=tr(`随机森林在 ${wins} 处的平均绝对误差低于持续法。对 12 处网格等权平均，随机森林为 ${m} °C，持续法为 ${b} °C。南京单独用于复核原实验。`,
    `The forest beat persistence on MAE at ${wins} of 12 grids. With equal weights, MAE was ${m} °C for the forest and ${b} °C for persistence. Nanjing is a separate replication check.`);
}
const timestamp = r=>Date.UTC(2024,1,1,r.i-8);
const marker = ()=>({silent:true,symbol:"none",label:{show:false},
  lineStyle:{color:value("sub"),type:"dashed"},data:[{xAxis:timestamp(sample[hour])}]});
function draw() {
  if (!chart) return;
  const colors=["ink","actual","yday"].map(k=>value(k));
  const date=v=>new Date(v+8*3600000).toISOString();
  chart.setOption({
    useUTC:true,animation:false,darkMode:document.documentElement.dataset.readerTheme==="dark",
    textStyle:{fontFamily:'"Portfolio Plex","Portfolio Han","Microsoft YaHei",sans-serif'},
    grid:{left:35,right:21,top:20,bottom:30,outerBoundsMode:"none"},
    tooltip:{trigger:"axis",confine:true,renderMode:"richText",backgroundColor:value("paper"),
      borderColor:value("rule"),textStyle:{color:value("ink"),fontSize:13},
      formatter:items=>[date(items[0].value[0]).slice(5,16).replace("T"," "),...items.map(item=>
        item.marker+" "+item.seriesName+" "+num(item.value[1])+" °C")].join("\n")},
    xAxis:{type:"time",min:timestamp(sample[0]),max:timestamp(sample.at(-1)),
      splitNumber:$("graph").clientWidth<450?4:6,axisTick:{show:false},axisLine:{lineStyle:{color:value("rule")}},
      axisLabel:{hideOverlap:true,color:value("sub"),formatter:v=>day?date(v).slice(11,16):date(v).slice(5,10).replace("-","/")}},
    yAxis:{type:"value",scale:true,splitNumber:4,axisLabel:{color:value("sub"),formatter:"{value}°"},
      splitLine:{lineStyle:{color:value("rule")}}},
    series:fields.map((k,j)=>({id:k,type:"line",name:names()[j],showSymbol:false,symbol:"circle",
      data:sample.map(row=>[timestamp(row),row[k]]),itemStyle:{color:colors[j]},
      lineStyle:{width:j===0?2.6:2.3,type:["solid","dashed","dotted"][j]},
      markLine:j===0?marker():undefined}))
  },{notMerge:true});
}

function inspect(i,move=true) {
  hour=i;
  const row=sample[i];
  $("hour").value=i;
  $("time").textContent=clock(row.i);
  $("current").textContent=name(city)+" · "+clock(row.i)+" · "+bias(row.error);
  $("point").textContent=tr(`${city.zh}附近参考气温 ${num(row.actual)} °C。随机森林报 ${num(row.forest)} °C，${bias(row.error)}。持续法报 ${num(row.persistence)} °C。`,
    `Near ${city.en}, ERA5 was ${num(row.actual)} °C. The forest gave ${num(row.forest)} °C, ${bias(row.error)}. Persistence gave ${num(row.persistence)} °C.`);
  $("hour").setAttribute("aria-valuetext",clock(row.i)+" "+$("point").textContent);
  $("matrix").querySelector(".current")?.classList.remove("current");
  city.cells[day?i:Math.floor(i/24)].classList.add("current");
  if (move && chart) chart.setOption({series:[{id:"actual",markLine:marker()}]});
}
function render() {
  sample=selected(city);
  $("day").value=day;
  document.querySelectorAll("[data-date]").forEach(btn=>btn.setAttribute("aria-pressed",String(+btn.dataset.date===day)));
  $("title").textContent=name(city)+" · "+dateLabel(day);
  $("hour").max=sample.length-1;
  renderMatrix();
  $("mae").textContent=tr(`随机森林 MAE ${num(city.mae,3)} °C`,`Forest MAE ${num(city.mae,3)} °C`);
  $("n").textContent=tr(`持续法 ${num(city.baseline,3)} °C`,`Persistence ${num(city.baseline,3)} °C`);
  $("local").textContent=tr("网格中心","Grid centre")+" "+city.grid[0]+"°N, "+city.grid[1]+"°E · "+sample.length+tr(" 个时刻"," hours");
  draw();inspect(hour,false);
}
function csv() {
  const lines=["city,target_UTC+8,reference_C,forest_C,persistence_C,forest_error_C"];
  for (const c of cities) for (const row of selected(c)) {
    lines.push([c.id,new Date(timestamp(row)+28800000).toISOString().slice(0,16),
      row.actual,row.forest,row.persistence,row.error.toFixed(6)].join(","));
  }
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="jiangsu-6h-202402"+(day?pad(day):"01-24")+".csv";
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
async function mount() {
  try {
    const {init}=await import("../models/vendor/echarts.mjs");
    chart=init($("graph"),null,{renderer:"svg"});
    draw();
    chart.getZr().on("click",e=>{
      if(!chart.containPixel({gridIndex:0},[e.offsetX,e.offsetY]))return;
      const time=chart.convertFromPixel({xAxisIndex:0},e.offsetX);
      const i=Math.round((time-timestamp(sample[0]))/3600000);
      if(i>=0 && i<sample.length){inspect(i);save(false);}
    });
    const size=new ResizeObserver(()=>{chart.resize();draw();});
    size.observe($("graph"));
    const theme=new MutationObserver(draw);
    theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-reader-theme"]});
    window.addEventListener("pagehide",e=>{
      if(!e.persisted){size.disconnect();theme.disconnect();chart.dispose();}
    });
  } catch(e) {
    chart?.dispose();chart=null;
    $("graph").hidden=true;$("fallback").hidden=false;
    console.warn("Chart unavailable",e);
  }
}
async function start() {
  const load=async url=>{
    const r=await fetch(url);
    if(!r.ok)throw new Error("Unable to load "+url);
    return r.json();
  };
  cities=unpack(...await Promise.all([load("grids.json"),load("forecasts.json")]));
  makeMatrix();
  $("loading").hidden=true;$("replay").hidden=false;
  restore();
  $("day").onchange=e=>selectDay(+e.target.value);
  document.querySelectorAll("[data-date]").forEach(b=>b.onclick=()=>selectDay(+b.dataset.date));
  $("hour").oninput=e=>{inspect(+e.target.value);save(false);};
  $("peak").onclick=()=>{
    const r=sample.reduce((a,b)=>Math.abs(a.error)>=Math.abs(b.error)?a:b);
    day=1+Math.floor(r.i/24);hour=r.i%24;render();save();$("hour").focus();
  };
  $("csv").onclick=csv;
  window.addEventListener("popstate",restore);
  document.addEventListener("portfolio-language-change",render);
  mount();
}
$("retry").onclick=()=>location.reload();
start().catch(e=>{
  $("error").hidden=false;
  $("loading").hidden=$("replay").hidden=true;
  console.error(e);
});
