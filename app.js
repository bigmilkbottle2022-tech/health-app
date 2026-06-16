/* ===== 悦活 · 健康管理 App — 逻辑 ===== */
'use strict';

/* ---------- 状态 ---------- */
const LS='yuehuo_health_v1';
const DEFAULT={
  profile:{name:'朋友',sex:'male',age:30,height:172,weight:68,goal:'keep',
           calorieGoal:2000,waterGoal:8,stepGoal:8000},
  diet:{}, water:{}, exercise:{}, steps:{}, weight:[], diag:[],
  firstRun:true
};
let S=load();

function load(){
  try{const r=JSON.parse(localStorage.getItem(LS)); if(r&&r.profile) return Object.assign({},DEFAULT,r);}catch(e){}
  return JSON.parse(JSON.stringify(DEFAULT));
}
function persist(){ localStorage.setItem(LS,JSON.stringify(S)); }
function save(){ S.updatedAt=Date.now(); persist(); if(supa)scheduleSync(); }

/* ---------- 云同步 (Supabase) ---------- */
const SK='yuehuo_sync_cfg';
let CFG=null; try{CFG=JSON.parse(localStorage.getItem(SK)||'null');}catch(e){}
let supa=null, syncMsg='未连接', pushT=null;
function initSupa(){ try{ if(CFG&&CFG.url&&CFG.key&&window.supabase){ supa=window.supabase.createClient(CFG.url,CFG.key); return true; } }catch(e){} supa=null; return false; }
function syncStatusText(){ return (CFG&&CFG.url)?syncMsg:'未开启 · 数据仅存本机'; }
function setSync(m){ syncMsg=m; const el=document.querySelector('#sync-st'); if(el)el.textContent=m; }
function hhmm(){ return new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}); }
function scheduleSync(){ if(!supa)return; clearTimeout(pushT); pushT=setTimeout(pushNow,1500); }
async function pushNow(){ if(!supa)return; setSync('同步中…');
  try{ const {error}=await supa.from('health_states').upsert({sync_id:CFG.id,data:S,updated_at:new Date().toISOString()});
    if(error)throw error; setSync('✅ 已同步 '+hhmm()); }
  catch(e){ setSync('⚠️ 同步失败：'+(e.message||'检查配置')); } }
async function pullNow(){ if(!supa)return false; setSync('同步中…');
  try{ const {data,error}=await supa.from('health_states').select('data').eq('sync_id',CFG.id).maybeSingle();
    if(error)throw error;
    if(data&&data.data){ const r=data.data;
      if((r.updatedAt||0)>=(S.updatedAt||0)){ S=Object.assign({},DEFAULT,r); persist(); setSync('✅ 已同步 '+hhmm()); }
      else { await pushNow(); } }
    else { await pushNow(); }
    return true; }
  catch(e){ setSync('⚠️ 连接失败：'+(e.message||'检查配置')); return false; } }

/* ---------- 工具 ---------- */
const $=s=>document.querySelector(s);
const pad=n=>String(n).padStart(2,'0');
function todayKey(){const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
let CUR=todayKey();
const uid=()=>Math.random().toString(36).slice(2,9);
const sum=(a,f)=>a.reduce((s,x)=>s+(f?f(x):x),0);
const round=(n,d=0)=>{const p=Math.pow(10,d);return Math.round(n*p)/p;};

function bmr(){const p=S.profile;const b=10*p.weight+6.25*p.height-5*p.age;return p.sex==='male'?b+5:b-161;}
function tdee(){return bmr()*1.4;}
function recalcGoal(){const t=tdee();const g=S.profile.goal;
  S.profile.calorieGoal=Math.round((g==='lose'?t-400:g==='gain'?t+300:t)/10)*10;}
function bmi(){const p=S.profile;const m=p.height/100;return m>0?round(p.weight/(m*m),1):0;}

function dayDiet(k=CUR){return S.diet[k]||[];}
function dayEx(k=CUR){return S.exercise[k]||[];}
function calIn(k=CUR){return Math.round(sum(dayDiet(k),x=>x.cal));}
function calOut(k=CUR){return Math.round(sum(dayEx(k),x=>x.cal));}
function macros(k=CUR){const d=dayDiet(k);return{p:round(sum(d,x=>x.p),0),c:round(sum(d,x=>x.c),0),f:round(sum(d,x=>x.f),0)};}

const greet=()=>{const h=new Date().getHours();return h<6?'夜深了':h<11?'早上好':h<14?'中午好':h<18?'下午好':h<23?'晚上好':'夜深了';};

/* ---------- 健康评分 ---------- */
function latestDiag(){return S.diag.length?S.diag[S.diag.length-1]:null;}
function analyze(values){
  const issues=[];const markers=[];
  MARKERS.forEach(m=>{
    let v=values[m.key]; if(v===undefined||v===null||v==='')return;
    v=parseFloat(v); if(isNaN(v))return;
    let status='good',iss=null;
    if(v>m.hi){status='high';iss=m.onHigh;}
    else if(v<m.lo){status='low';iss=m.onLow;}
    if((m.critHi&&v>=m.critHi)||(m.critLo&&v<=m.critLo))status='crit';
    markers.push({m,v,status});
    if(iss&&iss.sev>0){
      let sev=iss.sev; if(status==='crit')sev=3;
      issues.push({key:m.key,name:m.n,v,unit:m.unit,sev,...iss});
    }
  });
  issues.sort((a,b)=>b.sev-a.sev);
  return{issues,markers};
}
function healthScore(){
  const d=latestDiag();
  if(d){
    const {issues}=analyze(d.values);
    let pen=0; issues.forEach(i=>pen+=({3:16,2:8,1:3}[i.sev]||0));
    return Math.max(35,100-pen);
  }
  // 无体检 → 生活方式分
  let s=72;
  if(calOut()>0)s+=8;
  if((S.water[CUR]||0)>=S.profile.waterGoal)s+=8;
  const ci=calIn(),g=S.profile.calorieGoal;
  if(ci>0&&ci<=g*1.05)s+=8; else if(ci>g*1.25)s-=6;
  if(S.weight.length)s+=4;
  return Math.max(40,Math.min(96,s));
}
const grade=s=>s>=90?'A 优秀':s>=80?'B 良好':s>=70?'C 一般':s>=60?'D 偏弱':'需关注';

/* ---------- 视图切换 ---------- */
const VIEWS=['home','diet','exercise','diag','me'];
let view='home';
function go(v){
  view=v;
  VIEWS.forEach(x=>$('#view-'+x).classList.toggle('hidden',x!==v));
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('on',b.dataset.view===v));
  render();
  const sc=$('#view-'+v); if(sc)sc.scrollTop=0;
}
function render(){
  ({home:renderHome,diet:renderDiet,exercise:renderEx,diag:renderDiag,me:renderMe}[view])();
}

/* ---------- Toast ---------- */
let tT;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(tT);tT=setTimeout(()=>t.classList.remove('show'),1700);}

/* ---------- Sheet ---------- */
function openSheet(html){$('#sheet').innerHTML='<div class="grab"></div>'+html;$('#sheet').classList.add('show');$('#mask').classList.add('show');}
function closeSheet(){$('#sheet').classList.remove('show');$('#mask').classList.remove('show');}

/* ---------- 进度环 SVG ---------- */
function ring(val,max,color,label,unit){
  const r=34,c=2*Math.PI*r,pct=Math.min(1,max>0?val/max:0),off=c*(1-pct);
  return `<div class="ring-wrap"><div class="ring">
    <svg width="84" height="84" viewBox="0 0 84 84">
      <circle class="rc-bg" cx="42" cy="42" r="${r}" fill="none" stroke-width="8"/>
      <circle class="rc-fg" cx="42" cy="42" r="${r}" fill="none" stroke-width="8" stroke="${color}"
        stroke-dasharray="${c}" stroke-dashoffset="${off}"/>
    </svg>
    <div class="rv"><b>${val}</b><span>${unit||''}</span></div>
  </div><div class="rl">${label}</div></div>`;
}

/* ====================================================== 首页 */
function renderHome(){
  const p=S.profile, sc=healthScore(), ci=calIn(), co=calOut(), g=p.calorieGoal;
  const w=S.water[CUR]||0, st=S.steps[CUR]||0, d=latestDiag();
  let alert='';
  if(d){
    const {issues}=analyze(d.values);
    if(issues.length){
      const top=issues.slice(0,2).map(i=>`${i.e} ${i.t}`).join(' · ');
      alert=`<div class="card tight fadein" data-act="goto" data-view="diag" style="cursor:pointer;border-left:5px solid var(--rose)">
        <div class="card-h" style="margin-bottom:8px"><h3 style="font-size:15px">⚠️ 体检发现 ${issues.length} 项需关注</h3><span class="sub">查看 ›</span></div>
        <div style="font-size:13px;color:var(--ink2);font-weight:600;line-height:1.5">${top}${issues.length>2?' 等':''}</div></div>`;
    }else{
      alert=`<div class="card tight fadein" style="border-left:5px solid var(--good)"><div style="font-size:14px;font-weight:700;color:var(--primary-deep)">✅ 最近体检各项指标正常，继续保持！</div></div>`;
    }
  }
  const net=ci-co;
  $('#view-home').innerHTML=`
  <div class="topbar">
    <div class="hi">${greet()}<b>${p.name}，今天也要健康哦</b></div>
    <div class="avatar" data-act="goto" data-view="me">${(p.name[0]||'U')}</div>
  </div>
  <div class="hero fadein">
    <div class="hero-top">
      <div><div class="lab">今日健康评分</div><div class="score">${sc}<small>/100</small></div></div>
      <div class="grade">${grade(sc)}</div>
    </div>
    <div class="tip">${scoreTip(sc)}</div>
  </div>
  <div class="card fadein">
    <div class="card-h"><h3>今日概览</h3><span class="sub">${CUR.slice(5)}</span></div>
    <div class="rings">
      ${ring(ci,g,'#10b981','摄入','/'+g)}
      ${ring(co,400,'#f59e0b','消耗','kcal')}
      ${ring(w,p.waterGoal,'#0ea5e9','喝水',w+'/'+p.waterGoal)}
    </div>
    <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;background:var(--surface2);border-radius:14px;padding:11px 14px">
      <span style="font-size:13px;font-weight:700;color:var(--muted)">净热量</span>
      <span style="font-size:17px;font-weight:900;color:${net>g?'var(--rose)':'var(--primary-deep)'}">${net>=0?'+':''}${net} <small style="font-size:12px;color:var(--faint)">kcal</small></span>
    </div>
  </div>
  ${alert}
  <div class="tiles fadein">
    <div class="tile" data-act="goto" data-view="exercise"><div class="ic a">🔥</div><div class="tv">${co}<small>kcal</small></div><div class="tl">运动消耗 · ${dayEx().length}次</div></div>
    <div class="tile" data-act="goto" data-view="me"><div class="ic v">⚖️</div><div class="tv">${p.weight}<small>kg</small></div><div class="tl">BMI ${bmi()}</div></div>
  </div>
  <div class="section-t">体重趋势</div>
  <div class="card fadein"><canvas id="wchart" class="mini-chart"></canvas>
    ${S.weight.length<2?'<div class="empty" style="padding:14px 0"><div class="et" style="font-size:13px">在「我的」记录体重，这里会显示趋势</div></div>':''}
  </div>
  ${S.firstRun?`<button class="btn primary block fadein" data-act="seed" style="margin-top:4px">✨ 载入示例数据，先看看效果</button>`:''}
  <div style="height:8px"></div>`;
  drawWeight();
}
function scoreTip(s){
  const d=latestDiag();
  if(d){const{issues}=analyze(d.values);if(issues.length)return`体检有 ${issues.length} 项偏离正常，点下方卡片看改善建议 →`;return'各项指标良好，保持规律饮食和运动 💪';}
  if(calOut()===0)return'今天还没运动，去「运动」记一笔，评分会涨哦 🏃';
  if((S.water[CUR]||0)<S.profile.waterGoal)return'多喝水有益健康，今天喝够 8 杯了吗？💧';
  return'喂我一份体检报告，我帮你分析主要健康问题 📋';
}

/* ====================================================== 饮食 */
const MEALS=[{k:'breakfast',n:'早餐',e:'🌅'},{k:'lunch',n:'午餐',e:'☀️'},{k:'dinner',n:'晚餐',e:'🌙'},{k:'snack',n:'加餐',e:'🍎'}];
function renderDiet(){
  const ci=calIn(),g=S.profile.calorieGoal,m=macros(),w=S.water[CUR]||0;
  const pct=Math.min(100,Math.round(ci/g*100));
  let mealsHtml=MEALS.map(meal=>{
    const items=dayDiet().filter(x=>x.meal===meal.k);
    const mc=Math.round(sum(items,x=>x.cal));
    const rows=items.length?items.map(it=>`
      <div class="row"><div class="rico">${it.emoji}</div>
        <div class="rmain"><div class="rt">${it.name}</div><div class="rs">蛋白${it.p}g · 碳水${it.c}g · 脂肪${it.f}g</div></div>
        <div class="rval">${it.cal}<small> kcal</small></div>
        <div class="del" data-act="del-food" data-id="${it.id}">✕</div></div>`).join(''):
      `<div style="font-size:13px;color:var(--faint);padding:8px 0;font-weight:600">还没记录，点 + 添加</div>`;
    return `<div class="card tight fadein">
      <div class="meal-h"><div class="mt">${meal.e} ${meal.n} <span class="mc">${mc} kcal</span></div>
        <div class="chip-add" data-act="add-food" data-meal="${meal.k}">+ 添加</div></div>
      ${rows}</div>`;
  }).join('');
  $('#view-diet').innerHTML=`
  <div class="topbar"><div class="hi">饮食记录<b>今天吃了什么</b></div></div>
  <div class="card fadein">
    <div class="card-h"><h3>热量摄入</h3><span class="sub">目标 ${g} kcal</span></div>
    <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:10px">
      <span style="font-size:34px;font-weight:900;letter-spacing:-1px">${ci}</span>
      <span style="font-size:14px;color:var(--faint);font-weight:700">/ ${g} kcal · 还剩 ${Math.max(0,g-ci)}</span></div>
    <div class="bar ${ci>g?'warn':''}"><i style="width:${pct}%"></i></div>
    <div class="donut-wrap" style="margin-top:18px">
      <div class="donut"><canvas id="mchart" width="104" height="104"></canvas>
        <div class="dc"><b>${m.p+m.c+m.f}</b><span>总克数</span></div></div>
      <div style="flex:1">
        ${macroRow('蛋白质',m.p,'#10b981')}${macroRow('碳水',m.c,'#0ea5e9')}${macroRow('脂肪',m.f,'#f59e0b')}
      </div></div>
  </div>
  <div class="card tight fadein">
    <div class="meal-h"><div class="mt">💧 喝水 <span class="mc">${w*250} ml / ${S.profile.waterGoal*250} ml</span></div>
      <div class="chip-add" data-act="water-add">+ 一杯</div></div>
    <div class="water">${Array.from({length:S.profile.waterGoal},(_,i)=>`<div class="drop ${i<w?'on':''}" data-act="water-set" data-i="${i}">💧</div>`).join('')}</div>
  </div>
  ${mealsHtml}
  <div style="height:8px"></div>`;
  drawMacro(m);
}
function macroRow(name,val,col){
  return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:9px">
    <i style="width:9px;height:9px;border-radius:3px;background:${col}"></i>
    <span style="flex:1;font-size:13.5px;font-weight:700;color:var(--ink2)">${name}</span>
    <span style="font-size:14px;font-weight:800">${val}<small style="font-size:11px;color:var(--faint)">g</small></span></div>`;
}

/* ====================================================== 运动 */
function renderEx(){
  const co=calOut(),items=dayEx(),st=S.steps[CUR]||0,mins=sum(items,x=>x.min);
  let rows=items.length?items.map(it=>`
    <div class="row"><div class="rico">${it.emoji}</div>
      <div class="rmain"><div class="rt">${it.name}</div><div class="rs">${it.min} 分钟</div></div>
      <div class="rval">${it.cal}<small> kcal</small></div>
      <div class="del" data-act="del-ex" data-id="${it.id}">✕</div></div>`).join(''):
    `<div class="empty"><div class="ee">🏃</div><div class="et">今天还没运动</div><div class="es">点下方按钮记录一次运动</div></div>`;
  $('#view-exercise').innerHTML=`
  <div class="topbar"><div class="hi">运动记录<b>动起来更健康</b></div></div>
  <div class="tiles fadein">
    <div class="tile"><div class="ic a">🔥</div><div class="tv">${co}<small>kcal</small></div><div class="tl">今日消耗</div></div>
    <div class="tile"><div class="ic g">⏱️</div><div class="tv">${mins}<small>分钟</small></div><div class="tl">运动时长</div></div>
  </div>
  <div class="card tight fadein">
    <div class="meal-h"><div class="mt">👟 步数 <span class="mc">目标 ${S.profile.stepGoal}</span></div>
      <div class="chip-add" data-act="set-steps">编辑</div></div>
    <div style="display:flex;align-items:baseline;gap:8px;margin:6px 0 10px"><span style="font-size:30px;font-weight:900">${st}</span><span style="font-size:13px;color:var(--faint);font-weight:700">步</span></div>
    <div class="bar"><i style="width:${Math.min(100,st/S.profile.stepGoal*100)}%"></i></div>
  </div>
  <div class="section-t">近 7 天运动消耗</div>
  <div class="card fadein"><canvas id="echart" class="mini-chart"></canvas></div>
  <div class="card fadein">
    <div class="card-h"><h3>今日运动</h3><span class="sub">${items.length} 次</span></div>${rows}
    <button class="btn primary block" data-act="add-ex" style="margin-top:12px">+ 记录运动</button>
  </div>
  <div style="height:8px"></div>`;
  drawEx();
}

/* ====================================================== 体检 */
function renderDiag(){
  const d=latestDiag();
  let body;
  if(!d){
    body=`<div class="card fadein"><div class="empty"><div class="ee">📋</div>
      <div class="et">还没有体检记录</div><div class="es">录入指标 或 粘贴体检报告文本<br>我来帮你分析主要健康问题</div></div>
      <button class="btn primary block" data-act="open-diag" style="margin-top:6px">📝 录入 / 粘贴体检报告</button></div>`;
  }else{
    const {issues,markers}=analyze(d.values);
    const ok=issues.length===0;
    const summary=`<div class="diag-summary ${ok?'ok':'warn'} fadein">
      <div class="dlab">体检日期 ${d.date} · ${markers.length} 项指标</div>
      <div class="dbig">${ok?'🎉 各项指标均在正常范围':`发现 ${issues.length} 项主要问题需要关注`}</div>
      <div class="dmeta">${ok?'继续保持健康的生活方式':`严重 ${issues.filter(i=>i.sev>=2).length} 项 · 提示 ${issues.filter(i=>i.sev===1).length} 项 · 仅供参考，请遵医嘱`}</div></div>`;
    const issueCards=issues.map(i=>`
      <div class="issue sev${i.sev} fadein"><div class="ih"><span class="ie">${i.e}</span>
        <span class="it">${i.t}</span><span class="ibadge">${i.sev>=3?'危急':i.sev===2?'偏离较大':'轻度偏离'}</span></div>
        <div class="idesc">你的 <b>${i.name} ${i.v}${i.unit}</b>。${i.desc}</div>
        <div class="iadv">💡 <b>建议：</b>${i.adv}</div></div>`).join('');
    const markerList=`<div class="card fadein"><div class="card-h"><h3>全部指标</h3><span class="sub">点下方可更新</span></div>
      ${markers.map(x=>{
        const lab=x.status==='good'?'正常':x.status==='crit'?'危急':(x.status==='high'?'偏高':'偏低');
        return `<div class="marker"><span class="mdot ${x.status}"></span>
          <div class="mname"><div class="mn">${x.m.n}</div><div class="mr">参考 ${x.m.lo}–${x.m.hi}${x.m.unit}</div></div>
          <div class="mval"><div class="mv">${x.v}${x.m.unit}</div><span class="mtag ${x.status}">${lab}</span></div></div>`;
      }).join('')}</div>`;
    body=summary+
      (issues.length?`<div class="section-t">主要问题分析（${issues.length}）</div>`+issueCards:'')+
      markerList+
      `<button class="btn primary block" data-act="open-diag" style="margin-bottom:10px">＋ 录入新一次体检</button>`+
      (S.diag.length>1?`<div class="card tight fadein"><div class="card-h" style="margin-bottom:8px"><h3 style="font-size:14px">历史记录</h3></div>
        ${S.diag.slice(0,-1).reverse().map(r=>{const a=analyze(r.values);return `<div class="row"><div class="rico">📅</div><div class="rmain"><div class="rt">${r.date}</div><div class="rs">${Object.keys(r.values).length} 项指标</div></div><div class="rval" style="color:${a.issues.length?'var(--rose)':'var(--primary-deep)'}">${a.issues.length?a.issues.length+'项问题':'正常'}</div></div>`;}).join('')}</div>`:'');
  }
  $('#view-diag').innerHTML=`<div class="topbar"><div class="hi">体检分析<b>主要健康问题</b></div></div>${body}<div style="height:8px"></div>`;
}

/* ====================================================== 我的 */
function renderMe(){
  const p=S.profile;
  $('#view-me').innerHTML=`
  <div class="topbar"><div class="hi">我的<b>个人档案与目标</b></div>
    <div class="avatar" data-act="goto" data-view="home">${p.name[0]||'U'}</div></div>
  <div class="card fadein">
    <div class="card-h"><h3>身体档案</h3></div>
    <div class="field"><label>昵称</label><input class="input" id="f-name" value="${p.name}"></div>
    <div class="grid2">
      <div class="field"><label>性别</label>
        <select id="f-sex"><option value="male"${p.sex==='male'?' selected':''}>男</option><option value="female"${p.sex==='female'?' selected':''}>女</option></select></div>
      <div class="field"><label>年龄</label><input class="input" id="f-age" type="number" value="${p.age}"></div>
    </div>
    <div class="grid2">
      <div class="field"><label>身高 cm</label><input class="input" id="f-height" type="number" value="${p.height}"></div>
      <div class="field"><label>体重 kg</label><input class="input" id="f-weight" type="number" step="0.1" value="${p.weight}"></div>
    </div>
    <div class="field"><label>目标</label>
      <div class="seg" id="f-goal">
        <button data-g="lose" class="${p.goal==='lose'?'on':''}">减脂</button>
        <button data-g="keep" class="${p.goal==='keep'?'on':''}">保持</button>
        <button data-g="gain" class="${p.goal==='gain'?'on':''}">增肌</button></div></div>
    <button class="btn primary block" data-act="save-profile">保存档案</button>
  </div>
  <div class="card fadein">
    <div class="card-h"><h3>健康数据</h3></div>
    <div class="tiles" style="grid-template-columns:repeat(3,1fr)">
      <div class="tile tight" style="padding:13px"><div class="tv" style="font-size:20px">${bmi()}</div><div class="tl">BMI</div></div>
      <div class="tile tight" style="padding:13px"><div class="tv" style="font-size:20px">${Math.round(bmr())}</div><div class="tl">基础代谢</div></div>
      <div class="tile tight" style="padding:13px"><div class="tv" style="font-size:20px">${p.calorieGoal}</div><div class="tl">每日目标</div></div>
    </div>
    <div style="font-size:12.5px;color:var(--faint);margin-top:12px;line-height:1.5">BMI ${bmi()} — ${bmiLabel()}；每日热量目标按你的基础代谢×活动量×「${{lose:'减脂',keep:'保持',gain:'增肌'}[p.goal]}」自动计算。</div>
  </div>
  <div class="card fadein">
    <div class="card-h"><h3>☁️ 云同步</h3><span class="sub" id="sync-st">${syncStatusText()}</span></div>
    <div style="font-size:12.5px;color:var(--muted);line-height:1.55;margin-bottom:12px">手机和 Mac 填<b style="color:var(--primary-deep)">同一个同步码</b>即可两端实时同步、自动云备份。三个值在 README 里教你怎么拿。</div>
    <div class="field"><label>Supabase 项目 URL</label><input class="input" id="sy-url" value="${(CFG&&CFG.url)||''}" placeholder="https://xxxx.supabase.co"></div>
    <div class="field"><label>anon public key（可公开）</label><input class="input" id="sy-key" value="${(CFG&&CFG.key)||''}" placeholder="eyJhbGci..."></div>
    <div class="field"><label>同步码（两台设备填一致）</label><input class="input" id="sy-id" value="${(CFG&&CFG.id)||''}" placeholder="点下方「生成同步码」"></div>
    <div class="grid2"><button class="btn ghost" data-act="sync-gen">生成同步码</button><button class="btn ghost" data-act="sync-save">连接并同步</button></div>
    <button class="btn primary block" data-act="sync-now" style="margin-top:10px">⟳ 立即同步</button>
  </div>
  <div class="card fadein">
    <div class="card-h"><h3>数据管理</h3><span class="sub">本地 / 手动备份</span></div>
    <button class="btn ghost block" data-act="log-weight" style="margin-bottom:10px">⚖️ 记录今日体重</button>
    <div class="grid2">
      <button class="btn ghost" data-act="export">导出数据</button>
      <button class="btn ghost" data-act="import">导入数据</button></div>
    <button class="btn danger block" data-act="reset" style="margin-top:10px">清空所有数据</button>
  </div>
  <div style="text-align:center;font-size:11.5px;color:var(--faint);padding:6px 0 4px;line-height:1.6">悦活 · 本地健康管理 v1<br>分析结果仅供参考，不能替代专业医疗诊断</div>
  <div style="height:8px"></div>`;
  document.querySelectorAll('#f-goal button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#f-goal button').forEach(x=>x.classList.remove('on'));b.classList.add('on');});
}
function bmiLabel(){const b=bmi();return b<18.5?'偏瘦':b<24?'正常':b<28?'超重':'肥胖';}

/* ====================================================== 图表 */
let charts={};
function destroy(id){if(charts[id]){charts[id].destroy();delete charts[id];}}
function drawWeight(){
  if(typeof Chart==='undefined'||S.weight.length<2)return;
  const c=$('#wchart');if(!c)return;destroy('w');
  const data=S.weight.slice(-12);
  charts.w=new Chart(c,{type:'line',data:{labels:data.map(x=>x.date.slice(5)),
    datasets:[{data:data.map(x=>x.kg),borderColor:'#10b981',backgroundColor:'rgba(16,185,129,.12)',
      fill:true,tension:.4,pointRadius:3,pointBackgroundColor:'#10b981',borderWidth:3}]},
    options:miniOpts(true)});
}
function drawEx(){
  if(typeof Chart==='undefined')return;const c=$('#echart');if(!c)return;destroy('e');
  const days=[],labels=[],vals=[];const base=new Date();
  for(let i=6;i>=0;i--){const d=new Date(base);d.setDate(d.getDate()-i);
    const k=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    labels.push(['日','一','二','三','四','五','六'][d.getDay()]);
    vals.push(Math.round(sum(S.exercise[k]||[],x=>x.cal)));}
  charts.e=new Chart(c,{type:'bar',data:{labels,datasets:[{data:vals,
    backgroundColor:vals.map((v,i)=>i===6?'#10b981':'rgba(16,185,129,.3)'),borderRadius:7,maxBarThickness:26}]},
    options:miniOpts(false)});
}
function drawMacro(m){
  if(typeof Chart==='undefined')return;const c=$('#mchart');if(!c)return;destroy('m');
  const t=m.p+m.c+m.f;
  charts.m=new Chart(c,{type:'doughnut',data:{labels:['蛋白','碳水','脂肪'],
    datasets:[{data:t?[m.p,m.c,m.f]:[1,1,1],backgroundColor:['#10b981','#0ea5e9','#f59e0b'],borderWidth:0}]},
    options:{cutout:'72%',plugins:{legend:{display:false},tooltip:{enabled:t>0}},responsive:false,maintainAspectRatio:false}});
}
function miniOpts(line){return{responsive:true,maintainAspectRatio:false,
  plugins:{legend:{display:false},tooltip:{backgroundColor:'#0f172a',cornerRadius:8,padding:8}},
  scales:{x:{grid:{display:false},ticks:{color:'#94a3b8',font:{size:11,weight:'600'}}},
    y:{display:false,grid:{display:false},beginAtZero:!line}}};}

/* ====================================================== 弹窗：加食物 */
function sheetFood(meal){
  const chips=FOODS.map((f,i)=>`<div class="quick" data-act="food-pick" data-i="${i}" data-meal="${meal}">${f.e} ${f.n}<span class="qc">${f.cal}</span></div>`).join('');
  openSheet(`<h3>记录饮食</h3><div class="sh-sub">点食物快速添加，或手动输入</div>
    <div class="seg" id="meal-seg" style="margin-bottom:14px">${MEALS.map(x=>`<button data-meal="${x.k}" class="${x.k===meal?'on':''}">${x.e}${x.n}</button>`).join('')}</div>
    <div class="quick-grid">${chips}</div>
    <div style="border-top:1px solid var(--line);margin:14px 0 12px"></div>
    <div class="field"><label>自定义食物</label><input class="input" id="cf-name" placeholder="如：番茄炒蛋"></div>
    <div class="grid2"><div class="field"><label>热量 kcal</label><input class="input" id="cf-cal" type="number" placeholder="如 200"></div>
      <div class="field"><label>份量备注(选填)</label><input class="input" id="cf-note" placeholder="1份"></div></div>
    <button class="btn primary block" data-act="food-custom">添加自定义</button>`);
  document.querySelectorAll('#meal-seg button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#meal-seg button').forEach(x=>x.classList.remove('on'));b.classList.add('on');});
}
function curMeal(){const a=document.querySelector('#meal-seg button.on');return a?a.dataset.meal:'lunch';}

/* 弹窗：加运动 */
function sheetEx(){
  const chips=EXERCISES.map((x,i)=>`<div class="quick" data-act="ex-pick" data-i="${i}">${x.e} ${x.n}</div>`).join('');
  openSheet(`<h3>记录运动</h3><div class="sh-sub">选择运动并填写时长，自动估算消耗</div>
    <div class="quick-grid" id="ex-chips">${chips}</div>
    <div class="grid2" style="margin-top:12px">
      <div class="field"><label>时长 (分钟)</label><input class="input" id="ex-min" type="number" value="30"></div>
      <div class="field"><label>预估消耗</label><input class="input" id="ex-cal" value="—" readonly style="background:var(--surface2)"></div></div>
    <button class="btn primary block" data-act="ex-save">添加运动</button>`);
  let pickIdx=-1;
  document.querySelectorAll('#ex-chips .quick').forEach((q,i)=>q.onclick=()=>{
    document.querySelectorAll('#ex-chips .quick').forEach(x=>x.classList.remove('on'));q.classList.add('on');pickIdx=i;updEx();});
  $('#ex-min').oninput=updEx;
  function updEx(){if(pickIdx<0)return;const e=EXERCISES[pickIdx];const min=parseFloat($('#ex-min').value)||0;
    const cal=Math.round(e.met*S.profile.weight*(min/60));$('#ex-cal').value=cal+' kcal';$('#sheet').dataset.ex=pickIdx;$('#sheet').dataset.cal=cal;}
}

/* 弹窗：录体检 */
const ALIAS={
  sbp:['收缩压','高压'],dbp:['舒张压','低压'],glucose:['空腹血糖','血糖','葡萄糖','GLU'],
  hba1c:['糖化血红蛋白','糖化','HbA1c'],tc:['总胆固醇','胆固醇','CHOL','TC'],tg:['甘油三酯','TG'],
  ldl:['低密度脂蛋白','LDL'],hdl:['高密度脂蛋白','HDL'],ua:['尿酸','UA'],cr:['肌酐','CREA','Cr'],
  alt:['谷丙转氨酶','丙氨酸氨基转移酶','ALT'],ast:['谷草转氨酶','天门冬氨酸','AST'],
  hb:['血红蛋白','HGB','Hb'],wbc:['白细胞','WBC'],bmi:['BMI','体重指数'],rhr:['静息心率','心率'],bodyfat:['体脂率','体脂']};
function parseReport(txt){
  const out={};
  // 血压 120/80
  const bp=txt.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if(bp){out.sbp=bp[1];out.dbp=bp[2];}
  MARKERS.forEach(m=>{
    if(out[m.key]!==undefined)return;
    for(const a of (ALIAS[m.key]||[m.n])){
      const re=new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[^0-9\\-]{0,8}(\\d+\\.?\\d*)','i');
      const mm=txt.match(re); if(mm){out[m.key]=mm[1];break;}
    }
  });
  return out;
}
function sheetDiag(){
  const d=latestDiag();const v=d?d.values:{};
  const groups={};MARKERS.forEach(m=>{(groups[m.g]=groups[m.g]||[]).push(m);});
  const fields=Object.keys(groups).map(g=>`<div class="section-t" style="margin:14px 4px 8px">${g}</div>
    ${groups[g].map(m=>`<div class="field" style="margin-bottom:10px"><label>${m.n} <span style="color:var(--faint)">参考 ${m.lo}–${m.hi}${m.unit}</span></label>
      <input class="input dg-in" data-key="${m.key}" type="number" step="0.01" value="${v[m.key]||''}" placeholder="${m.unit||'数值'}"></div>`).join('')}`).join('');
  openSheet(`<h3>录入体检指标</h3><div class="sh-sub">可手动填，或把报告文字粘贴进来自动识别</div>
    <textarea id="dg-paste" placeholder="把体检报告里的文字粘贴到这里，例如：&#10;血压 138/92  空腹血糖 6.8  尿酸 480  甘油三酯 2.1 ..." style="height:84px;margin-bottom:8px"></textarea>
    <button class="btn ghost block sm" data-act="dg-parse" style="margin-bottom:6px">🔍 智能识别填入下方</button>
    ${fields}
    <button class="btn primary block" data-act="dg-save" style="margin-top:14px">保存并分析</button>`);
}

/* ====================================================== 事件 */
$('#fab').onclick=()=>openSheet(`<h3>快速记录</h3><div class="sh-sub">想记点什么？</div>
  <div style="display:grid;gap:10px;margin-top:4px">
    <button class="btn ghost block" data-act="qa" data-t="food" style="justify-content:flex-start;font-size:15px">🍽️ 记一餐饮食</button>
    <button class="btn ghost block" data-act="qa" data-t="ex" style="justify-content:flex-start;font-size:15px">🏃 记一次运动</button>
    <button class="btn ghost block" data-act="qa" data-t="water" style="justify-content:flex-start;font-size:15px">💧 喝水 +1 杯</button>
    <button class="btn ghost block" data-act="qa" data-t="diag" style="justify-content:flex-start;font-size:15px">📋 录入体检报告</button>
  </div>`);
$('#mask').onclick=closeSheet;
document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>go(b.dataset.view));

$('.app').addEventListener('click',async e=>{
  const el=e.target.closest('[data-act]');if(!el)return;
  const a=el.dataset.act;
  switch(a){
    case 'sync-gen':{const id='yh-'+Math.random().toString(36).slice(2,10)+Math.random().toString(36).slice(2,6);const i2=$('#sy-id');if(i2)i2.value=id;break;}
    case 'sync-save':{const url=$('#sy-url').value.trim(),key=$('#sy-key').value.trim(),id=$('#sy-id').value.trim();
      if(!url||!key||!id){toast('请填完整 URL / key / 同步码');return;}
      CFG={url,key,id};localStorage.setItem(SK,JSON.stringify(CFG));
      if(!initSupa()){toast('Supabase 库未加载，请联网后重试');return;}
      toast('连接中…');const ok=await pullNow();toast(ok?'☁️ 已连接并同步':'连接失败，检查配置');render();break;}
    case 'sync-now':{if(!supa){toast('请先填写并连接');return;}await pushNow();await pullNow();toast('已同步');render();break;}
    case 'goto':go(el.dataset.view);break;
    case 'seed':seedDemo();break;
    case 'add-food':sheetFood(el.dataset.meal||'lunch');break;
    case 'food-pick':{const f=FOODS[+el.dataset.i];const meal=curMeal();
      (S.diet[CUR]=S.diet[CUR]||[]).push({id:uid(),name:f.n,emoji:f.e,cal:f.cal,p:f.p,c:f.c,f:f.f,meal});
      save();toast(`已添加 ${f.n} ${f.cal}kcal`);render();break;}
    case 'food-custom':{const n=$('#cf-name').value.trim();const cal=parseFloat($('#cf-cal').value);
      if(!n||!cal){toast('请填名称和热量');return;}
      (S.diet[CUR]=S.diet[CUR]||[]).push({id:uid(),name:n,emoji:'🍽️',cal:Math.round(cal),p:0,c:0,f:0,meal:curMeal()});
      save();closeSheet();toast('已添加');render();break;}
    case 'del-food':S.diet[CUR]=dayDiet().filter(x=>x.id!==el.dataset.id);save();render();break;
    case 'water-add':S.water[CUR]=(S.water[CUR]||0)+1;save();toast('💧 +1 杯');render();break;
    case 'water-set':{const i=+el.dataset.i;S.water[CUR]=(S.water[CUR]||0)>i+1?i:i+1;save();render();break;}
    case 'add-ex':sheetEx();break;
    case 'ex-save':{const i=$('#sheet').dataset.ex;if(i===undefined){toast('请选择运动');return;}
      const e2=EXERCISES[+i];const min=parseFloat($('#ex-min').value)||0;const cal=parseInt($('#sheet').dataset.cal)||0;
      if(!min){toast('请填时长');return;}
      (S.exercise[CUR]=S.exercise[CUR]||[]).push({id:uid(),name:e2.n,emoji:e2.e,min,cal});
      save();closeSheet();toast(`已记录 ${e2.n} ${cal}kcal`);render();break;}
    case 'del-ex':S.exercise[CUR]=dayEx().filter(x=>x.id!==el.dataset.id);save();render();break;
    case 'set-steps':{const v=prompt('今天走了多少步？',S.steps[CUR]||0);if(v!==null){S.steps[CUR]=parseInt(v)||0;save();render();}break;}
    case 'open-diag':sheetDiag();break;
    case 'dg-parse':{const t=$('#dg-paste').value;const got=parseReport(t);let n=0;
      document.querySelectorAll('.dg-in').forEach(inp=>{if(got[inp.dataset.key]!==undefined){inp.value=got[inp.dataset.key];n++;}});
      toast(n?`识别出 ${n} 项指标`:'未识别到，请手动填写');break;}
    case 'dg-save':{const values={};document.querySelectorAll('.dg-in').forEach(inp=>{if(inp.value!=='')values[inp.dataset.key]=inp.value;});
      if(!Object.keys(values).length){toast('请至少填一项');return;}
      S.diag.push({date:todayKey(),values});save();closeSheet();toast('已保存，正在分析');go('diag');break;}
    case 'qa':{closeSheet();const t=el.dataset.t;
      if(t==='food'){go('diet');sheetFood('lunch');}
      else if(t==='ex'){go('exercise');sheetEx();}
      else if(t==='water'){S.water[CUR]=(S.water[CUR]||0)+1;toast('💧 +1 杯');if(view==='diet'||view==='home')render();}
      else if(t==='diag'){go('diag');sheetDiag();}break;}
    case 'save-profile':{const p=S.profile;p.name=$('#f-name').value.trim()||'朋友';p.sex=$('#f-sex').value;
      p.age=parseInt($('#f-age').value)||30;p.height=parseFloat($('#f-height').value)||172;p.weight=parseFloat($('#f-weight').value)||68;
      const g=document.querySelector('#f-goal button.on');p.goal=g?g.dataset.g:'keep';recalcGoal();save();toast('档案已保存');render();break;}
    case 'log-weight':{const v=prompt('今天体重 (kg)',S.profile.weight);if(v!==null){const kg=parseFloat(v);if(kg){S.profile.weight=kg;
      const today=todayKey();const ex=S.weight.find(x=>x.date===today);if(ex)ex.kg=kg;else S.weight.push({date:today,kg});recalcGoal();save();toast('已记录体重');render();}}break;}
    case 'export':{const blob=new Blob([JSON.stringify(S,null,2)],{type:'application/json'});const u=URL.createObjectURL(blob);
      const a2=document.createElement('a');a2.href=u;a2.download='悦活健康数据.json';a2.click();URL.revokeObjectURL(u);toast('已导出');break;}
    case 'import':{const inp=document.createElement('input');inp.type='file';inp.accept='.json';
      inp.onchange=()=>{const fr=new FileReader();fr.onload=()=>{try{S=Object.assign({},DEFAULT,JSON.parse(fr.result));save();toast('导入成功');render();}catch(e){toast('文件格式错误');}};fr.readAsText(inp.files[0]);};inp.click();break;}
    case 'reset':if(confirm('确定清空所有数据？此操作不可恢复')){localStorage.removeItem(LS);S=JSON.parse(JSON.stringify(DEFAULT));S.firstRun=false;save();toast('已清空');go('home');}break;
  }
});

/* ---------- 示例数据 ---------- */
function seedDemo(){
  S.firstRun=false;
  S.profile={name:'小悦',sex:'male',age:34,height:175,weight:74,goal:'lose',calorieGoal:2000,waterGoal:8,stepGoal:8000};
  recalcGoal();
  S.diet[CUR]=[
    {id:uid(),name:'燕麦',emoji:'🥣',cal:150,p:5,c:27,f:3,meal:'breakfast'},
    {id:uid(),name:'鸡蛋',emoji:'🥚',cal:78,p:6,c:.6,f:5,meal:'breakfast'},
    {id:uid(),name:'牛奶',emoji:'🥛',cal:150,p:8,c:12,f:8,meal:'breakfast'},
    {id:uid(),name:'米饭',emoji:'🍚',cal:230,p:5,c:51,f:.5,meal:'lunch'},
    {id:uid(),name:'鸡胸肉',emoji:'🍗',cal:165,p:31,c:0,f:3.6,meal:'lunch'},
    {id:uid(),name:'炒青菜',emoji:'🥬',cal:90,p:3,c:8,f:6,meal:'lunch'},
    {id:uid(),name:'奶茶',emoji:'🧋',cal:340,p:4,c:55,f:11,meal:'snack'}];
  S.exercise[CUR]=[{id:uid(),name:'快走',emoji:'🚶',min:40,cal:Math.round(4.3*74*40/60)},
    {id:uid(),name:'力量训练',emoji:'💪',min:30,cal:Math.round(5*74*30/60)}];
  S.water[CUR]=5;S.steps[CUR]=6420;
  const base=new Date();
  for(let i=7;i>=1;i--){const d=new Date(base);d.setDate(d.getDate()-i);const k=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    S.weight.push({date:k,kg:round(75-(7-i)*0.13,1)});
    S.exercise[k]=[{id:uid(),name:'跑步',emoji:'🏃',min:20+i*2,cal:200+i*15}];}
  S.weight.push({date:CUR,kg:74});
  S.diag=[{date:CUR,values:{sbp:118,dbp:78,glucose:6.3,hba1c:5.8,tc:5.0,tg:1.9,ldl:3.2,hdl:1.2,ua:455,alt:35,hb:150,bmi:24.2,rhr:72}}];
  save();toast('示例数据已载入');render();
}

/* ---------- 启动 ---------- */
recalcGoal();
go('home');
if(initSupa()){ setSync('同步中…'); pullNow().then(()=>render()); }
