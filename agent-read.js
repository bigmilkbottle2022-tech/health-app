#!/usr/bin/env node
/* agent-read.js — 让 Claude(agent) 实时读取你手机更新的健康数据
   用法：node agent-read.js
   依赖 .agent-config.json（本地·已 gitignore·不外传）：
   { "url":"https://xxx.supabase.co", "key":"eyJ...anon...", "syncId":"yh-xxxx" }
*/
const fs = require('fs'), path = require('path');
const DIR = __dirname;
const CFG_PATH = path.join(DIR, '.agent-config.json');

if (!fs.existsSync(CFG_PATH)) {
  console.log('⚠ 还没配置。请在', CFG_PATH, '建一个文件：');
  console.log('{ "url":"你的Supabase项目URL", "key":"anon public key", "syncId":"App里生成的同步码" }');
  console.log('（三个值都在 App 的「我的 → 云同步」里）');
  process.exit(0);
}
const cfg = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
// 复用 data.js 里的体检指标库（单一数据源，不复制）
const MARKERS = (new Function(fs.readFileSync(path.join(DIR, 'data.js'), 'utf8') + ';return MARKERS;'))();

(async () => {
  const url = `${cfg.url}/rest/v1/health_states?sync_id=eq.${encodeURIComponent(cfg.syncId)}&select=data,updated_at`;
  const r = await fetch(url, { headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key } });
  if (!r.ok) { console.log('❌ 读取失败 HTTP', r.status, '\n', await r.text()); process.exit(1); }
  const rows = await r.json();
  if (!rows.length) { console.log('云端暂无数据（先在手机上记一笔并同步）'); process.exit(0); }
  const S = rows[0].data, upd = rows[0].updated_at;
  const d = new Date();
  const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const diet = (S.diet && S.diet[k]) || [], ex = (S.exercise && S.exercise[k]) || [];
  const ci = Math.round(diet.reduce((a,x)=>a+(x.cal||0),0)), co = Math.round(ex.reduce((a,x)=>a+(x.cal||0),0));
  const P = S.profile || {};

  console.log('════════ ' + (P.name||'用户') + ' · 健康数据（云端最新 ' + upd + '）════════');
  console.log(`📅 今日 ${k}`);
  console.log(`  🍽️ 摄入 ${ci} kcal / 目标 ${P.calorieGoal||'-'}   🔥 运动 ${co} kcal   💧 ${(S.water&&S.water[k])||0} 杯   👟 ${(S.steps&&S.steps[k])||0} 步`);
  if (diet.length) console.log('  饮食: ' + diet.map(x=>`${x.name}(${x.cal})`).join(', '));
  if (ex.length)   console.log('  运动: ' + ex.map(x=>`${x.name} ${x.min}min`).join(', '));

  if (S.diag && S.diag.length) {
    const last = S.diag[S.diag.length-1], issues = [];
    MARKERS.forEach(m => {
      let v = last.values[m.key]; if (v==null||v==='') return; v = parseFloat(v); if (isNaN(v)) return;
      if (v > m.hi) issues.push(`${m.n} ${v}${m.unit}↑(参考${m.lo}-${m.hi})`);
      else if (v < m.lo) issues.push(`${m.n} ${v}${m.unit}↓(参考${m.lo}-${m.hi})`);
    });
    console.log(`\n📋 最近体检 ${last.date}（${Object.keys(last.values).length} 项）`);
    console.log(issues.length ? '  ⚠ 异常 ' + issues.length + ' 项: ' + issues.join(' | ') : '  ✅ 全部正常');
  }
  if (S.weight && S.weight.length)
    console.log('\n⚖️ 体重: ' + S.weight.slice(-6).map(w=>`${w.date.slice(5)} ${w.kg}kg`).join(' → '));
  // 给 agent 用的完整原始 JSON（需要深度分析时）
  console.log('\n──── RAW(供深度分析) ────\n' + JSON.stringify(S));
})().catch(e => { console.log('错误:', e.message); process.exit(1); });
