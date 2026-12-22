(() => {
'use strict';
const $ = id => document.getElementById(id);
const html = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  chip:'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  task:'M8 4h8v4H8zM7 6H4v15h16V6h-3M8 14l3 3 5-6',
  server:'M3 3h18v7H3z M3 14h18v7H3zM7 6h1m-1 11h1',
  arrow:'M9 5l7 7-7 7'
};
const icon = (name,cls='')=>'<svg aria-hidden="true" class="'+cls+'" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>';
const num=(v,n=3)=>Number.isFinite(v)?v.toFixed(n):'—';
const sign=(v,n=2)=>Number.isFinite(v)?(v>0?'+':v<0?'−':'')+num(Math.abs(v),n):'—';
const model=k=>k==='h3'?'H3':'Wan2.2';
const hour=(v,sec=true)=>new Date(1000*v).toLocaleTimeString('en-GB',{timeZone:'America/Los_Angeles',hour12:false,hour:'2-digit',minute:'2-digit',...(sec?{second:'2-digit'}:{})});
const card=(r)=>html(r.gpu)+' ×'+r.cards;
const logo=r=>`<span class="model"><span class="tile ${r.model==='wan22'?'wan':''}">${r.model==='h3'?'H3':'W'}</span>${model(r.model)}</span>`;
const pct=(a,b)=>b?100*a/b:0;
const totals=(rows,k)=>rows.reduce((a,r)=>a+r[k],0);
const dual=(a,b)=>Number.isFinite(a)&&Number.isFinite(b);
const tag=(cls,label)=>`<span class="status ${cls}"><i class="dot"></i>${html(label)}</span>`;
const title=(label,subtitle,actions='')=>`<div class="title"><div><h1>${label}</h1><div class="title-info">${subtitle}</div></div><div class="title-tags">${actions}</div></div>`;
const tabs=(key,options,v,cls='switch')=>`<div class="${cls}">${options.map(([k,t])=>`<button data-key="${key}" data-value="${k}" class="${v===k?'active':''}" aria-pressed="${v===k}">${t}</button>`).join('')}</div>`;
const segments=(done,total,split=false)=>`<span class="segments" aria-hidden="true">${Array.from({length:total},(_,i)=>`<i class="${i<done?'filled':''} ${split&&i===3?'break':''}"></i>`).join('')}</span>`;
const state={view:'live',filter:'all',which:'h3',scope:'prefix',metric:'p50_s',cell:'h3-H200-4',opened:null};
const metrics={'p50_s':['p50','秒',false],'p90_s':['p90','秒',false],'video_s_per_hour':['吞吐','视频秒 / 小时',true],'energy_kj':['能耗','kJ / 视频',false]};
const names={base:'基线',sync:'候选版',nightly:'候选版'};
function baselineChange(arms){
 const ref=arms.find(a=>a.name==='base'), candidate=arms.find(a=>a.name!=='base');
 if(!dual(ref?.median,candidate?.median)||ref.median<=0)return null;
 return 100*(candidate.median/ref.median-1);
}
function change(g){
 if(!Number.isFinite(g))return '';
 return `<span class="tag ${g<0?'green':g>0?'red':'grey'}">Omni ${g<0?'快':g>0?'慢':'持平'} ${num(Math.abs(g),3)}%</span>`;
}
function bars(p,scope,fullPage=false){
 const d=p[scope];
 const button=fullPage?`<button class="plain" data-key="which" data-value="${p.model}">${state.which===p.model?'当前明细':'查看明细'}</button>`:`<button class="plain" data-pair="${p.model}">逐条对比</button>`;
 const line=(name,v,cls='')=>`<div class="pair-line"><div class="between"><span>${name}</span><b>${num(v)} s</b></div><div class="track"><i class="${cls}" style="width:${pct(v,Math.max(d.omni,d.sgl))}%"></i></div></div>`;
 const missing=('Omni '+p.omni_done+'/20 · SGLang '+p.sgl_done+'/20，等待'+(scope==='prefix'?'前三条齐全':'完整验收'));
 return `<section class="pair ${fullPage?'panel':''} ${fullPage&&p.model===state.which?'selected':''}"><div class="card-title">
 <div class="line" style="gap:8px">${logo(p)} <small>×${p.cards}</small></div>${d?change(d.gap):tag('amber','待验收')}</div>
 ${d?line('vLLM-Omni',d.omni)+line('SGLang',d.sgl,'sgl'):`<p class="space">${html(missing)}</p>`}
 <div class="between pair-bottom"><span>${d?'Omni '+d.faster+'/'+d.count+' 条更快':'等待成绩'} · ${scope==='prefix'?'短测':p.verified?'已核验':'完整计划'}</span>${button}</div></section>`;
}
let data=fallback, pending=false, synced=false, offline=false;
const feed='https://raw.githubusercontent.com/lishunyang12/vgx-omni-dashboard/live/progress.json';
const rowId=r=>[r.model,r.gpu,r.cards].join('-');
function stats(){
 const rows=data.experiments, done=totals(rows,'done'), total=totals(rows,'total');
 const n=s=>rows.filter(r=>r.state===s).length;
 const stat=(name,ico,v,extra,foot,cls='',info='')=>`<section class="panel stat ${cls}"><div class="card-title">${name}${icon(ico)}</div>
 <div class="value"><b class="number">${v}<span>${extra}</span></b>${info}</div>${foot}</section>`;
 const verified=rows.filter(r=>r.verified).length;
 return `<div class="stats">
 ${stat('实测请求','pulse',done,' / '+total,segments(done,total),'primary','<strong style="margin-left:auto">'+num(pct(done,total),1)+'%</strong>')}
 ${stat('进行中的配置','chip',n('running'),' / '+rows.length,'<small>含准备、测量与分析</small>')}
 ${stat('等待中的配置','clock',n('pending'),' 组','<small>双版本各测 3 条</small>')}
 ${stat('已评分','task',verified,' / '+rows.length,'<small>'+(n('error')?n('error')+' 组待复核':'时延与参考质量')+'</small>')}
 </div>`;
}
function label(r){
 if(r.state==='error')return tag('red','待复核');
 if(r.verified)return tag('green','已评分');
 if(r.state==='pending')return tag('amber','等待中');
 if(r.done===r.total)return tag('blue','已测完');
 if(r.state==='unknown')return tag('grey','同步中');
 return tag('green',r.phase);
}
function details(r){
 const a=r.arms;
 const scale=Math.max(1,...a.flatMap(x=>x.samples));
 const arm=a.map(x=>`<div class="arm"><div class="between"><b>${names[x.name]}</b><span class="meta">${x.warm?'已预热':'待预热'} · ${x.done}/3</span></div>
 ${x.samples.map((s,i)=>`<div class="sample"><span>样本 ${i+1}</span><span class="track"><i style="width:${pct(s,scale)}%"></i></span><b>${num(s)} s</b></div>`).join('')||'<p>等待实测样本</p>'}
 ${Number.isFinite(x.median)?`<p>中位数 ${num(x.median)} s ${Number.isFinite(x.psnr)?' · PSNR '+num(x.psnr,2)+' dB':''}</p>`:''}</div>`).join('');
 const diff=baselineChange(a);
 const summary=diff!==null?`候选版相对同卡 Omni 基线的时延变化 <b class="${diff<0?'good':diff>0?'bad':''}">${sign(diff)}%</b>`:
    a.length>1?'两个版本各完成 3 条后显示时延变化。':'只有候选版本，暂无同卡基线。';
 return `<div class="detail"><div class="arms">${arm}</div><p>${summary}</p></div>`;
}
function list(){
 const rows=data.experiments.filter(r=>state.filter==='all'||r.model===state.filter);
 const order=r=>r.state==='error'?0:r.verified?2:r.state==='pending'?3:1;
 rows.sort((a,b)=>order(a)-order(b)||b.done-a.done);
 return `<div class="panel"><div class="heading"><h2>多卡短测 <small>${rows.length} 组配置</small></h2>${tabs('filter',[['all','全部'],['h3','H3'],['wan22','Wan2.2']],state.filter)}</div>
 <div class="list-head"><span>模型</span><span>GPU</span><span>状态</span><span>实测进度</span><span class="right">中位数 (s)</span><span></span></div>
 ${rows.map(r=>{
   const expanded=state.opened===rowId(r);
   const last=r.arms.at(-1),arm=Number.isFinite(last.median)?last:r.arms[0];
   const diff=baselineChange(r.arms);
   const summary=diff!==null?`<span class="mini delta ${diff<0?'good':diff>0?'bad':''}">较基线 ${sign(diff)}%</span>`:
    `<span class="mini">${Number.isFinite(arm.median)?r.arms.length===1?'单版本':names[arm.name]:'待满 3 条'}</span>`;
   return `<div class="group"><button class="job" data-open="${rowId(r)}" aria-expanded="${expanded}">
    ${logo(r)}<span class="hardware"><span class="hw">${card(r)}</span><span class="id">${r.arms.length===1?'单版本':'双版本'}</span></span>
    <span class="phase">${label(r)}${r.done===r.total&&!r.verified?'<span class="mini">'+html(r.phase)+'</span>':''}</span>
    <span class="prog">${segments(r.done,r.total,true)}<span class="number">${r.done}/${r.total}</span></span>
    <span class="right"><b class="number">${num(arm.median)}</b>${summary}</span>
    <span class="expand" aria-hidden="true">${expanded?'−':'+'}</span></button>${expanded?details(r):''}</div>`;
 }).join('')}
 <div class="footnote">展开查看逐条时延与参考视频 PSNR。预热和性能采样另计。双版本均为 Omni，负值表示候选版时延下降。</div></div>`;
}
function liveView(){
 const opts='<span class="label">BF16</span><span class="label">并发 1</span><span class="label">端到端时延</span>';
 return title('推理优化看板','H3 与 Wan2.2 <i>·</i> 第二轮 <i>·</i> 每版本 3 条',opts)+stats()+
 `<div class="cols"><div class="stack">${list()}</div><div class="stack">
 <div class="panel"><div class="heading"><h2>H200 同卡对照</h2><span class="meta">前三条 · 中位数</span></div>
 ${data.pairs.map(p=>bars(p,'prefix')).join('')}
 <div class="footnote">独立的双引擎实验，未计入短测进度。时延越低越好。</div></div>
 <div class="panel"><div class="heading"><h2>完整对照进度</h2><span class="meta">每端 20 条</span></div>
 ${data.pairs.map(p=>`<button class="pair-progress" data-whole="${p.model}"><span class="between">${logo(p)}<span class="meta">${p.verified?'已核验':p.omni_done===20&&p.sgl_done===20?'待验收':'测量中'}</span></span>
 ${[['Omni',p.omni_done],['SGLang',p.sgl_done]].map(([label,n])=>`<span class="meter"><span>${label}</span>${segments(n,20)}<span class="number right">${n}/20</span></span>`).join('')}</button>`).join('')}
 </div></div></div>`;
}
function pairView(){
 const p=data.pairs.find(x=>x.model===state.which)||data.pairs[0];
 const short=state.scope==='prefix';
 const rows=p.cases.slice(0,short?3:20).map(r=>({...r,saved:dual(r.sgl,r.omni)?r.sgl-r.omni:null}));
 const max=Math.max(.01,...rows.map(r=>Math.abs(r.saved||0)));
 const scope=tabs('scope',[['prefix','前三条'],['full','完整 20 条']],state.scope);
 return title('H200 同卡对照','相同硬件、输入和种子 <i>·</i> 提交至媒体下载完成 <i>·</i> 秒',scope)+
 `<div class="pair-grid">${data.pairs.map(z=>bars(z,state.scope,true)).join('')}</div>
 <section class="panel space"><div class="heading"><h2>${model(p.model)} · H200 ×${p.cards}</h2>${tabs('which',[['h3','H3'],['wan22','Wan2.2']],p.model)}</div>
 <div class="padded"><p>Omni ${p.omni_done}/20　SGLang ${p.sgl_done}/20　${p.verified?'完整计分与运行日志已核验':'完整成绩待验收'}</p></div>
 <div class="case-grid table-head"><span>样本</span><span class="right">Omni</span><span class="right">SGLang</span><span class="center">更慢　/　更快</span><span class="right">节省 (s)</span><span class="right">ΔPSNR</span></div>
 ${rows.map((r,i)=>`<div class="case-grid"><span>${String(i+1).padStart(2,'0')}</span><span class="right">${num(r.omni)}</span><span class="right">${num(r.sgl)}</span>
 <span class="diverge">${r.saved!==null?`<i class="${r.saved<0?'neg':''}" style="${r.saved<0?'right':'left'}:50%;width:${Math.abs(r.saved)*50/max}%"></i>`:''}</span>
 <b class="right ${r.saved<0?'bad':r.saved>0?'good':''}">${sign(r.saved,3)}</b><span class="right">${sign(r.psnr_delta,2)}</span></div>`).join('')}
 <div class="footnote">节省时间为 SGLang 减去 Omni。ΔPSNR 为 Omni 减去 SGLang 的参考视频分数，单位 dB。前三条仅用于快速筛选。</div></section>`;
}

const cellId=r=>[r.model,r.gpu,r.cards].join('-');
function publicView(){
 const rows=reference.rows;
 const k=state.metric;
 const [label,unit,up]=metrics[k];
 const gap=r=>r?.omni&&r.sgl?100*(r.omni[k]/r.sgl[k]-1):null;
 const better=g=>up?g>0:g<0;
 const present=rows.filter(r=>gap(r)!==null);
 const chosen=rows.find(r=>cellId(r)===state.cell)||rows[0];
 const version=(r,n)=>{
  if(!r)return '<div><h3>'+n+'</h3><p>暂无同口径数据</p></div>';
  return `<div><h3>${n}</h3><b>${num(r[k],2)}</b><small>${unit}</small><p>${html(r.date)}<br>TP${html(r.tp)} / U${html(r.u)}<br><code>${html(r.version)}</code></p>
  <a href="https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(r.run)}" target="_blank" rel="noreferrer">查看运行</a></div>`;
 };
 const cell=r=>{
  if(!r)return '<div class="cell">—</div>';
  const g=gap(r),color=better(g)?'var(--green)':'var(--coral)';
  const active=chosen===r;
  return `<button aria-pressed="${active}" class="cell ${active?'active':''}" data-key="cell" data-value="${cellId(r)}" aria-label="${model(r.model)} ${card(r)} ${g===null?'单侧数据':sign(g)+'%'}"
  style="${g!==null?'color:'+color+';background:color-mix(in srgb,'+color+' '+Math.min(22,5+Math.abs(g)*.62)+'%,var(--white))':''}">
  <b>${g===null?'缺一侧':sign(g)+'%'}</b><small>${num(r.omni?.[k],2)} / ${num(r.sgl?.[k],2)}</small></button>`;
 };
 const matrix=[];
 for(const m of ['h3','wan22']){
  const subset=rows.filter(r=>r.model===m);
  for(const gpu of new Set(subset.map(r=>r.gpu))){
   matrix.push(`<div class="model-head"><small>${model(m)}</small>${html(gpu)}</div>`+
    [1,2,4,8].map(n=>cell(subset.find(r=>r.gpu===gpu&&r.cards===n))).join(''));
  }
 }
 return title('VGX 公开成绩',html(reference.at.slice(0,10))+' 快照 <i>·</i> 20/20 成功 <i>·</i> BF16 <i>·</i> 并发 1',
 tabs('metric',Object.entries(metrics).map(([key,v])=>[key,v[0]]),k))+
 `<div class="cols"><div class="panel"><div class="heading"><h2>${label} · ${unit}</h2><div class="legend"><b class="good">Omni 领先 ${present.filter(r=>better(gap(r))).length} / ${present.length}</b><span>${up?'越高':'越低'}越好</span></div></div>
 <div class="matrix"><span></span>${[1,2,4,8].map(n=>'<div class="colhead">'+n+' 卡</div>').join('')}${matrix.join('')}</div>
 <div class="footnote">差距按 Omni ÷ SGLang − 1 计算。数值依次为 Omni / SGLang。点击格子查看版本和日期。</div></div>
 <aside class="panel focus"><div class="heading"><h2>${model(chosen.model)} · ${card(chosen)}</h2>
 ${gap(chosen)===null?tag('grey','缺少配对'):`<span class="tag ${better(gap(chosen))?'green':'red'}">${sign(gap(chosen))}%</span>`}</div>
 <div class="padded"><p>${label} · ${unit}</p><div class="vers">${version(chosen.omni,'Omni')}${version(chosen.sgl,'SGLang')}</div>
   ${chosen.layout||!chosen.sgl||!chosen.omni?'':'<div class="note">两端的并行配置不同。</div>'}
 <p>取双方最新公开实测。节点和软件版本可能不同，所有入选记录均未取得发布质量资格。此视图不包含本地短测。</p>
 <p class="space"><a href="https://inferencex.semianalysis.com/vgx" target="_blank" rel="noreferrer">InferenceX VGX</a></p></div></aside></div>`;
}
function draw(){
 const focused=document.activeElement;
 const oldKey=focused?.dataset?.key||null,oldVal=focused?.dataset?.value,oldRun=focused?.dataset?.open;
 document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===state.view);b.setAttribute('aria-current',b.dataset.view===state.view?'page':'false')});
 $('screen').innerHTML=state.view==='live'?liveView():state.view==='pairs'?pairView():publicView();
 if(oldKey||oldRun){
  const btn=[...$('screen').querySelectorAll('button')].find(el=>
            oldRun?el.dataset.open===oldRun:el.dataset.key===oldKey&&el.dataset.value===oldVal);
  if(btn)btn.focus({preventScroll:true});
 }
 fresh();
}
function fresh(){
 const stale=!data.terminal && Date.now()/1000 - data.at > 420;
 const notes=[];
 if (offline) notes.push('暂时无法取得最新结果，已保留最近一次快照。');
 else if(stale) notes.push('数据更新延迟。请以最后采集时间为准。');
 if(data.warning)notes.push('部分数据暂未同步。');
 if(data.experiments.some(r=>r.state==='error'))notes.push('部分配置需要复核。');
 const label=data.terminal?'已结束':offline?'离线快照':stale?'更新延迟':!synced?'连接中':data.warning?'部分同步':'实时更新';
 $('live').textContent=label;
 $('live').className=notes.length?'warn':'ok';
 $('time').textContent=hour(data.at)+' PT';
 $('time').dateTime=new Date(data.at*1000).toISOString();
 $('warning').textContent=notes.join(' ');
 $('warning').hidden=!notes.length;
 const date=new Date(data.at*1000).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
 $('foot').textContent='数据时间 '+date+' '+hour(data.at)+' PT · '+(data.terminal?'采集结束':'每 30 秒检查更新');
}
function valid(d){
 return Number.isSafeInteger(d?.at)&&typeof d.terminal==='boolean'&&typeof d.warning==='boolean'&&
  Array.isArray(d.experiments)&&d.experiments.length===7&&d.experiments.every((r,i)=>{
   const fixed=fallback.experiments[i];
   return r.model===fixed.model && r.gpu===fixed.gpu && r.cards===fixed.cards && r.total===fixed.total &&
    Number.isInteger(r.done)&&r.done>=0&&r.done<=r.total&&typeof r.phase==='string'&&
    Array.isArray(r.arms)&&r.arms.length===fixed.arms.length&&r.arms.every((a,j)=>a.name===fixed.arms[j].name&&Array.isArray(a.samples)&&a.samples.every(Number.isFinite));
  })&&Array.isArray(d.pairs)&&d.pairs.length===2&&d.pairs.every((p,i)=>p.model===fallback.pairs[i].model&&p.cards===fallback.pairs[i].cards&&
    [p.omni_done,p.sgl_done].every(n=>Number.isInteger(n)&&n>=0&&n<=20)&&Array.isArray(p.cases)&&p.cases.length<=20&&
    [p.prefix,p.full].every(x=>x===null||[x.faster,x.count,x.omni,x.sgl,x.gap].every(Number.isFinite)));
}
async function pull(manual=false){
 if(pending)return;
 pending=true;
 const ac=new AbortController();
 const timeout=setTimeout(()=>ac.abort(),12000);
 try{
  const tick=manual?Date.now():Math.floor(Date.now()/30000);
  const result=await fetch(feed+'?t='+tick,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal});
  if(!result.ok)throw Error('HTTP');
  const next=await result.json();
  if(!valid(next))throw Error('Invalid projection');
  synced=true;offline=false;
  if(next.at>data.at){data=next;draw()}
 }catch{offline=true}
 finally{clearTimeout(timeout);pending=false;fresh();setTimeout(()=>$('refresh').classList.remove('busy'),350)}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b)return;
 if(b.id==='refresh'){$('refresh').classList.add('busy');pull(true);return}
 const a=b.dataset;
 if(a.view)state.view=a.view;
 else if(a.pair||a.whole){state.view='pairs';state.which=a.pair||a.whole;state.scope=a.whole?'full':'prefix'}
 else if(a.open)state.opened=state.opened===a.open?null:a.open;
 else if(a.key)state[a.key]=a.value;
 else return;
 draw();
 if(a.pair||a.whole||a.view)window.scrollTo(0,0);
 if(a.key==='cell'&&innerWidth<991)document.querySelector('.focus')?.scrollIntoView({block:'nearest'});
});
draw();pull();
setInterval(()=>{if(!document.hidden&&!data.terminal)pull();fresh()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pull()});
})();
