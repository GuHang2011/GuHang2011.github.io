const $ = id => document.getElementById(id);
const tr = (zh,en) => document.documentElement.lang.startsWith("zh") ? zh : en;
const pad = n => String(n).padStart(2,"0");
const num = (n,d=2) => n.toFixed(d).replace("-","−");
const names = () => ({
  actual:tr("参考气温","ERA5"), full:tr("完整模型","Full model"),
  noClock:tr("去掉时刻","No clock"), short:tr("去掉历史","No history"), instant:tr("仅当前气温","Temp only")
});
const variants = ["noClock","short","instant"];
const keys = ["full",...variants];
const seeds = ["42","7","2024"];
const dayText = d => tr(`2 月 ${d} 日`,`${d} Feb`);
const err = (r,k) => Math.abs(r[k]-r.actual);
const mae = (rows,k) => rows.reduce((s,r)=>s+err(r,k),0)/rows.length;
const signed = (x,d=3) => (x>0?"+":"")+num(x,d);
const issueTime = r => new Date(Date.parse(r.time+"Z")-6*3600000).toISOString().slice(0,16);
const stamp = time => time.slice(5,16).replace("-","/").replace("T"," ");
let collection, rows, sample, day, hour, model, seed, chart;
const seriesKeys = () => ["actual","full",model];

function unpack(data) {
  const valid = arr => Array.isArray(arr) && arr.length===576;
  if (data.lead!==6 || data.history!==24 || data.seed!==42 || data.timezone!=="Asia/Shanghai" ||
      !valid(data.rows) || data.rows.some((r,i)=>r.time!=="2024-02-"+pad(Math.floor(i/24)+1)+"T"+pad(i%24)+":00" ||
      ["actual","persistence",...keys].some(k=>!Number.isFinite(r[k])))) throw Error("Invalid hourly forecasts");
  const pool = {"42":data.rows};
  for (const s of seeds.slice(1)) {
    const extra=data.sensitivity?.[s];
    if (keys.some(k=>!valid(extra?.[k]) || !extra[k].every(Number.isFinite))) throw Error("Invalid seed comparison");
    pool[s]=data.rows.map((r,i)=>({...r,...Object.fromEntries(keys.map(k=>[k,extra[k][i]]))}));
  }
  return pool;
}
function restore(){
  const q=new URL(location.href).searchParams;
  const integer=(k,min,max,fallback)=>{
    const v=q.get(k);
    return /^\d+$/.test(v) && +v>=min && +v<=max ? +v : fallback;
  };
  day=integer("day",1,24,15);
  hour=integer("hour",0,23,10);
  seed=seeds.includes(q.get("seed")) ? q.get("seed") : "42";
  model=variants.includes(q.get("model")) ? q.get("model") : "noClock";
  render();
}
function record(push=true) {
  const u=new URL(location.href);
  for (const [k,v] of Object.entries({model,day,hour,seed})) u.searchParams.set(k,v);
  if (u.href!==location.href) {
    try { history[push?"pushState":"replaceState"](history.state,"",u); } catch { /* Keep controls usable offline. */ }
  }
}
function overview() {
  const scores=Object.fromEntries(keys.map(k=>[k,mae(rows,k)]));
  $("seed").value=seed;
  for (const k of keys) $(k).textContent=num(scores[k],3);
  for (const b of document.querySelectorAll("[data-model]")) b.setAttribute("aria-pressed",String(b.dataset.model===model));
  $("clock-one").textContent=num(scores.instant-scores.short,3)+" °C";
  $("clock-day").textContent=num(scores.noClock-scores.full,3)+" °C";
  const delta = scores[model]-scores.full;
  const text = names()[model];
  $("overall").textContent=tr(`${text}，MAE 比完整模型${delta>0?"增加":"减少"} ${num(Math.abs(delta),3)} °C。`,
    `${text} · MAE over 24 days changed by ${signed(delta)} °C.`);
  const daily = Array.from({length:24},(_,j)=>{
    const part=rows.slice(j*24,j*24+24);
    return mae(part,model)-mae(part,"full");
  });
  const max = Math.ceil(Math.max(...daily.map(Math.abs))*2)/2 || 1;
  $("upper").textContent="+"+max;
  $("lower").textContent="−"+max;
  $("worse").textContent=tr("误差变大","Higher MAE")+" · "+daily.filter(n=>n>0).length+tr(" 天"," d");
  $("better").textContent=tr("误差变小","Lower MAE")+" · "+daily.filter(n=>n<0).length+tr(" 天"," d");
  for (const [i,b] of [...$("days").children].entries()) {
    const v=daily[i];
    b.className=v>0?"worse":"better";
    b.style.setProperty("--amount",Math.abs(v/max)*50+"%");
    b.setAttribute("aria-pressed",String(day===i+1));
    b.title=dayText(i+1)+" · ΔMAE "+signed(v)+" °C";
    b.setAttribute("aria-label",b.title);
  }
  const part=mae(sample,model);
  $("day-note").textContent=dayText(day)+" · MAE "+num(mae(sample,"full"),3)+" → "+num(part,3)+" °C ("+signed(daily[day-1])+")";
}
function marker() {
  return {silent:true,symbol:"none",label:{show:false},
    lineStyle:{type:"dashed",color:getComputedStyle(document.documentElement).getPropertyValue("--sub").trim()},
    data:[{xAxis:hour}]};
}
function draw() {
  if (!chart) return;
  const theme=getComputedStyle(document.documentElement);
  const color=key=>theme.getPropertyValue("--"+key).trim();
  const stroke=["ink","actual","yday"].map(color);
  chart.setOption({
    animation:false, darkMode:document.documentElement.dataset.readerTheme==="dark",
    textStyle:{fontFamily:'"Portfolio Plex","Portfolio Han","Microsoft YaHei",sans-serif'},
    grid:{left:39,right:22,top:17,bottom:30,outerBoundsMode:"none"},
    tooltip:{trigger:"axis",confine:true,renderMode:"richText",backgroundColor:color("paper"),
      borderColor:color("rule"),textStyle:{color:color("ink"),fontSize:13},
      formatter:points=>[pad(points[0].dataIndex)+":00",...points.map(p=>p.seriesName+"  "+num(p.value[1])+" °C")].join("\n")},
    xAxis:{type:"value",min:0,max:23,interval:$("graph").clientWidth<450?6:4,
      axisTick:{show:false},axisLine:{lineStyle:{color:color("rule")}},
      axisLabel:{hideOverlap:true,color:color("sub"),formatter:v=>pad(v)+":00"}},
    yAxis:{type:"value",scale:true,splitNumber:4,axisLabel:{color:color("sub"),formatter:"{value}°"},
      splitLine:{lineStyle:{color:color("rule")}}},
    series:seriesKeys().map((key,i)=>({
      id:key,type:"line",name:names()[key],showSymbol:false,symbol:"circle",symbolSize:7,
      data:sample.map((r,j)=>[j,r[key]]),itemStyle:{color:stroke[i]},
      lineStyle:{width:i===0?2.8:2.3,type:["solid","dashed","dotted"][i]},
      markLine:i===0?marker():undefined
    }))
  },{notMerge:true});
}
function inspect(next, update=true) {
  hour=next;
  const r=sample[hour], date=stamp(issueTime(r));
  $("time").textContent=pad(hour)+":00";
  $("hour").value=hour;
  $("issue").textContent=tr(`${date} 起报 · 当时气温 ${num(r.persistence,1)} °C`,`Issued ${date} at ${num(r.persistence,1)} °C`);
  for (const [i,key] of seriesKeys().entries()) {
    const tag=["actual","full","selected"][i];
    $("value-"+tag).textContent=num(r[key]);
    if (i>0) $("err-"+tag).textContent=num(err(r,key));
  }
  const gap=err(r,model)-err(r,"full");
  const local=names()[model];
  const description={noClock:"去掉时刻后",short:"去掉历史气温后",instant:"仅用当前气温时"};
  $("point").textContent=Math.abs(gap)<0.005 ? tr("两组绝对误差相差不到 0.005 °C。","The absolute errors differ by less than 0.005 °C.") :
    tr(`${pad(hour)}:00，${description[model]}，绝对误差比完整模型${gap>0?"大":"小"} ${num(Math.abs(gap))} °C。`,
       `${pad(hour)}:00 · ${local} had ${num(Math.abs(gap))} °C ${gap>0?"more":"less"} absolute error than the full model.`);
  $("hour").setAttribute("aria-valuetext",stamp(r.time)+" · "+seriesKeys().map(k=>names()[k]+" "+num(r[k])+" °C").join(", "));
  if (update && chart) chart.setOption({series:[{id:"actual",markLine:marker()}]});
}
function render(){
  rows=collection[seed];
  sample=rows.slice((day-1)*24,day*24);
  overview();
  $("variant").textContent=$("source").textContent=names()[model];
  $("date").textContent=dayText(day)+tr(" · 逐小时气温"," · Hourly °C");
  draw();inspect(hour,false);
}
function chooseDay(d) {
  day=d;render();record();
}
function download() {
  const columns=["actual","persistence",...keys];
  const lines=["seed,issue_utc8,target_utc8,"+columns.map(k=>k+"_C").join(","),
    ...rows.map(r=>[seed,issueTime(r)+"+08:00",r.time+"+08:00",...columns.map(k=>r[k])].join(","))];
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([lines.join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"}));
  a.download="nanjing-6h-ablation-seed-"+seed+".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
async function mount(){
  try {
    const {init}=await import("../models/vendor/echarts.mjs");
    chart=init($("graph"),null,{renderer:"svg"});
    draw();
    chart.getZr().on("click",event=>{
      const xy=[event.offsetX,event.offsetY];
      if (!chart.containPixel({gridIndex:0},xy)) return;
      const i=Math.round(chart.convertFromPixel({xAxisIndex:0},xy[0]));
      if(i>=0 && i<24){inspect(i);record(false);}
    });
    const size=new ResizeObserver(()=>{chart.resize();draw();});
    size.observe($("graph"));
    const palette=new MutationObserver(draw);
    palette.observe(document.documentElement,{attributes:true,attributeFilter:["data-reader-theme"]});
    window.addEventListener("pagehide",e=>{
      if(!e.persisted){size.disconnect();palette.disconnect();chart.dispose();chart=null;}
    });
  } catch(e) {
    chart?.dispose();chart=null;
    $("graph").hidden=true;$("fallback").hidden=false;
  }
}
async function boot(){
  const res=await fetch("results.json");
  if (!res.ok) throw Error("Forecasts missing");
  collection=unpack(await res.json());
  for(let i=1;i<=24;i++){
    const b=document.createElement("button");
    b.innerHTML="<span class='bar'></span><span>"+pad(i)+"</span>";
    b.onclick=()=>chooseDay(i);
    b.onkeydown=e=>{
      if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const next=Math.min(24,Math.max(1,i+(e.key==="ArrowRight"?1:-1)));
      chooseDay(next);$("days").children[next-1].focus();
    };
    $("days").append(b);
  }
  $("loading").hidden=true;$("experiment").hidden=false;
  restore();
  for(const b of document.querySelectorAll("[data-model]")) b.onclick=()=>{model=b.dataset.model;render();record();};
  $("seed").onchange=()=>{seed=$("seed").value;render();record();};
  for(const b of document.querySelectorAll("[data-case]")) b.onclick=()=>{
    const [d,h,k]=b.dataset.case.split(",");
    model=k;hour=+h;chooseDay(+d);$("hour").focus({preventScroll:true});
    document.querySelector(".detail").scrollIntoView({block:"start"});
  };
  $("hour").oninput=e=>{inspect(+e.target.value);record(false);};
  $("gap").onclick=()=>{
    const biggest=sample.reduce((a,b)=>Math.abs(a[model]-a.full)>=Math.abs(b[model]-b.full)?a:b);
    inspect(sample.indexOf(biggest));record();$("hour").focus();
  };
  $("csv").onclick=download;
  document.addEventListener("portfolio-language-change",render);
  window.addEventListener("popstate",restore);
  mount();
}
$("retry").onclick=()=>location.reload();
boot().catch(()=>{
  $("error").hidden=false;
  $("loading").hidden=$("experiment").hidden=true;
});
