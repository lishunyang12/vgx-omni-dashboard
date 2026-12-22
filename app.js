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
const sections={live:'overview',cases:'cases',review:'review',pairs:'compare',public:'vgx'};
const viewFromURL=()=>Object.keys(sections).find(k=>'#'+sections[k]===location.hash.split('/')[0])||'live';
const trialFromURL=()=>location.hash.startsWith('#review/')?location.hash.split('/')[1]:'';
const state={trial:trialFromURL(),reviewFilter:'all',view:viewFromURL(),filter:'all',study:'h3',samples:'20',series:'history',point:'last',which:'h3',scope:'full',metric:'p50_s',cell:'h3-H200-4',opened:null};
const metrics={'p50_s':['p50','秒',false],'p90_s':['p90','秒',false],'video_s_per_hour':['吞吐','视频秒 / 小时',true],'energy_kj':['能耗','kJ / 视频',false]};
const names={base:'基线',sync:'候选版',nightly:'候选版'};
function baselineChange(arms){
 const ref=arms.find(a=>a.name==='base'), candidate=arms.find(a=>a.name!=='base');
 if(!dual(ref?.median,candidate?.median)||ref.median<=0)return null;
 return 100*(candidate.median/ref.median-1);
}
let data=fallback, pending=false, synced=false, offline=false;
const feed='https://raw.githubusercontent.com/lishunyang12/vgx-omni-dashboard/live/progress.json';
const rowId=r=>[r.model,r.gpu,r.cards].join('-');
function reviewLink(r){
 const decision=VgxReview.evaluate(r,groupState(r));
 return `<a class="review-link" href="#review/${cellId(r)}"><span>${html(decision.label)}</span>查看实验复盘 →</a>`;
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
 return `<div class="detail"><div class="arms">${arm}</div><p>${summary}</p>${reviewLink(r)}</div>`;
}
function groupState(r){
 if(r.state==='error')return 'error';
 if(r.verified)return 'scored';
 if(r.state==='pending')return 'waiting';
 return 'active';
}
const shortPhase=r=>r.phase;
const privateNotes=()=>'';
const models=[['all','全部'],['h3','H3'],['wan22','Wan2.2']];
const hardware=['A100','H100','H200','B200','B300','MI355X'];
const byCard=(a,b)=>hardware.indexOf(a.gpu)-hardware.indexOf(b.gpu)||a.cards-b.cards;
const selected=r=>state.filter==='all'||r.model===state.filter;

function progressOverview(rows){
 const amount=totals(rows,'done'),total=totals(rows,'total');
 const stage=rows.map(groupState);
 const count=s=>stage.filter(x=>x===s).length;
 const metric=(label,value,cls='')=>`<div class="summary-metric ${cls}"><span>${label}</span><b class="number">${value}</b></div>`;
 return `<section aria-label="短测进度" class="summary-bar panel">
   <div class="summary-main"><div class="between"><span>实测请求</span><strong>${num(pct(amount,total),1)}%</strong></div>
    <div class="summary-track"><b class="number">${amount}<small> / ${total}</small></b>${segments(amount,total)}</div></div>
   <div class="summary-counts">
   ${metric('已评分',count('scored')+'<small> / '+rows.length+'</small>','scored')}
   ${metric('进行中',count('active'))}
   ${metric('等待中',count('waiting'))}
   ${count('error')?metric('待复核',count('error'),'bad'):''}</div>
 </section>`;
}
function statusPill(r){
 const s=groupState(r);
 if(s==='error')return tag('red','待复核');
 if(s==='scored')return tag('green','已评分');
 if(s==='waiting')return tag('grey','等待中');
 if(r.done===r.total)return tag('blue','待评分');
 return tag('blue',shortPhase(r));
}
function runRow(r){
 const id=rowId(r), open=state.opened===id;
 const base=r.arms.find(a=>a.name==='base'), test=r.arms.find(a=>a.name!=='base');
 const diff=baselineChange(r.arms);
 const delta=diff!==null?`<b class="difference ${diff<0?'gain':diff>0?'loss':''}">${sign(diff)}%</b>`:
  !base?'<span class="no-ref">单版本</span>':'<span class="missing">—</span>';
 const score=(v,key)=>`<span class="${key} right number ${Number.isFinite(v)?'':'missing'}">${num(v)}</span>`;
 return `<div class="run-line">
  <button class="job experiment ${!Number.isFinite(base?.median)&&!Number.isFinite(test?.median)?'unmeasured':''}" data-open="${html(id)}" aria-expanded="${open}" aria-controls="more-${html(id)}">
   <span class="run-name"><span class="sr-only">${model(r.model)} </span><b>${html(r.gpu)}</b><span>×${r.cards}</span></span>
   <span class="run-state">${statusPill(r)}</span>
   <span class="run-progress">${segments(r.done,r.total,true)}<span class="number">${r.done}/${r.total}</span></span>
   ${score(base?.median,'base-time')}${score(test?.median,'test-time')}
   <span class="run-delta right">${delta}</span><span class="fold" aria-hidden="true">${open?'−':'+'}</span>
  </button>
  <div id="more-${html(id)}" ${open?'':'hidden'}>${open?details(r):''}</div></div>`;
}
function shortlist(rows){
 const groups=models.slice(1).map(([m])=>{
   const items=rows.filter(r=>r.model===m).sort(byCard);
   if(!items.length)return '';
   return `<section class="model-block" aria-label="${model(m)}">
   <div class="model-divider">${logo({model:m})}<small>${items.filter(r=>groupState(r)==='scored').length} / ${items.length} 已评分</small></div>
   ${items.map(runRow).join('')}</section>`;
 }).join('');
 return `<section class="panel shortlist">
  <div class="section-heading"><h2>Omni 版本对比</h2><span class="meta">每版 3 条 · 中位数 (s)</span></div>
  <div class="run-head"><span>GPU</span><span>状态</span><span>请求</span><span class="right">基线</span><span class="right">候选</span><span class="right">时延变化</span><span></span></div>
  ${groups}
  <div class="footnote">时延变化 = 候选 ÷ 基线 − 1，负值更快。展开查看逐条时延与参考质量。</div>
 </section>`;
}
function compactPair(p){
 const d=p.full;
 const badge=d?`<strong class="${d.gap<0?'good':d.gap>0?'bad':''}">${sign(d.gap,3)}%</strong>`:tag('amber','待验收');
 return `<button class="compact-pair" data-whole="${html(p.model)}" aria-label="${model(p.model)} H200 ×${p.cards} 完整对照">
  <span class="pair-top"><b>${model(p.model)} <span>H200 ×${p.cards}</span></b>${badge}</span>
  <span class="pair-scores"><span>Omni <b>${d?num(d.omni)+' s':p.omni_done+'/20'}</b></span><span>SGLang <b>${d?num(d.sgl)+' s':p.sgl_done+'/20'}</b></span></span>
  ${d?`<span class="wins"><span class="win-strip" aria-hidden="true">${p.cases.map(c=>`<span class="${c.omni<c.sgl?'win':c.omni>c.sgl?'lose':''}"></span>`).join('')}</span><span>Omni 更快 ${d.faster}/${d.count}</span></span>`:''}
 </button>`;
}
function followups(rows){
 const notes=[];
 for(const r of rows.slice().sort(byCard)){
   const base=r.arms.find(a=>a.name==='base'),test=r.arms.find(a=>a.name!=='base');
   const add=(label,priority)=>notes.push({r,label,priority});
   if(groupState(r)==='error'){add('运行异常，检查计时与评分',0);continue}
   if(!r.verified)continue;
   if(!base)add('只有候选结果，待补同卡基线',3);
   if(baselineChange(r.arms)>0)add('候选版时延升高，待复测',1);
   const decision=VgxReview.evaluate(r,groupState(r));
   const worst=decision.pairs[decision.worst]?.psnr;
   if(worst<0)add(`样本 ${decision.worst+1} 的 PSNR 下降 ${num(-worst,4)} dB`,2);
   else if(dual(base?.psnr,test?.psnr)&&base.psnr-test.psnr>=.001)
     add(`PSNR 中位数降低 ${num(base.psnr-test.psnr)} dB`,2);
 }
 if(!notes.length)return '';
 return `<section class="panel reviews"><div class="section-heading"><h2>待复核</h2><span class="counter">${notes.length}</span></div>
 ${notes.sort((a,b)=>a.priority-b.priority).map(({r,label})=>`<button data-review="${html(rowId(r))}" class="review">
   <span><b>${model(r.model)}</b> · ${card(r)}</span><span>${html(label)}</span>
 </button>`).join('')}</section>`;
}
function liveView(){
 const rows=data.experiments.filter(selected);
 const pairs=data.pairs.filter(selected);
 return title('推理优化总览','第二轮 <i>·</i> BF16 <i>·</i> 并发 1 <i>·</i> 端到端时延',tabs('filter',models,state.filter))+
 progressOverview(rows)+`<div class="overview-columns">${shortlist(rows)}
 <aside class="rail">${pairs.length?`<section class="panel head-to-head">
 <div class="section-heading"><h2>Omni 与 SGLang</h2><span class="meta">同卡 · 20 条</span></div>
 ${pairs.map(compactPair).join('')}
 <div class="footnote">按 SGLang 中位数计算时延变化。点击查看逐条对照。</div></section>`:''}
 ${followups(rows)}${privateNotes()}</aside></div>`;
}
function bars(p,scope){
 const d=p[scope],isChosen=state.which===p.model;
 const label=scope==='full'?'完整 20 条':'前三条';
 return `<button class="panel pair pick-pair ${isChosen?'selected':''}" data-key="which" data-value="${p.model}" aria-pressed="${isChosen}">
 <span class="pair-top"><b>${model(p.model)} <span>H200 ×${p.cards}</span></b>${d?`<strong class="${d.gap<0?'good':d.gap>0?'bad':''}">${sign(d.gap,3)}%</strong>`:tag('amber','待验收')}</span>
 <span class="pair-scores"><span>Omni <b>${d?num(d.omni)+' s':p.omni_done+'/20'}</b></span><span>SGLang <b>${d?num(d.sgl)+' s':p.sgl_done+'/20'}</b></span></span>
 <span class="pair-foot">${label}${d?' · Omni 有 '+d.faster+' 条时延更低':''}</span>
 </button>`;
}
function qualitySummary(rows){
 const deltas=rows.map(r=>r.psnr_delta).filter(Number.isFinite);
 if(!rows.length||deltas.length!==rows.length)return '';
 return `<p class="quality-note">Omni 的参考 PSNR 有 ${deltas.filter(v=>v>0).length}/${deltas.length} 条更高，最低差值为 ${sign(Math.min(...deltas),3)} dB。</p>`;
}

function pairView(){
 const p=data.pairs.find(x=>x.model===state.which)||data.pairs[0];
 const short=state.scope==='prefix';
 const rows=p.cases.slice(0,short?3:20).map(r=>({...r,saved:dual(r.sgl,r.omni)?r.sgl-r.omni:null}));
 const max=Math.max(.01,...rows.map(r=>Math.abs(r.saved||0)));
 const scope=tabs('scope',[['full','完整 20 条'],['prefix','前三条']],state.scope);
 return title('H200 同卡对照','相同硬件、输入和种子 <i>·</i> 提交至媒体下载完成 <i>·</i> 秒',scope)+
 `<div class="pair-grid">${data.pairs.map(z=>bars(z,state.scope,true)).join('')}</div>
 <section class="panel space"><div class="heading"><h2>${model(p.model)} · H200 ×${p.cards}</h2><span class="meta">逐条对照 · 秒</span></div>
 <div class="padded"><p>Omni ${p.omni_done}/20　SGLang ${p.sgl_done}/20　${p.verified?'完整计分与运行日志已核验':'完整成绩待验收'}</p>${qualitySummary(rows)}</div>
 <div class="case-grid table-head"><span>样本</span><span class="right">Omni</span><span class="right">SGLang</span><span class="center">更慢　/　更快</span><span class="right">节省 (s)</span><span class="right">ΔPSNR</span></div>
 ${rows.map((r,i)=>`<div class="case-grid"><span>${String(i+1).padStart(2,'0')}</span><span class="right">${num(r.omni)}</span><span class="right">${num(r.sgl)}</span>
 <span class="diverge">${r.saved!==null?`<i class="${r.saved<0?'neg':''}" style="${r.saved<0?'right':'left'}:50%;width:${Math.abs(r.saved)*50/max}%"></i>`:''}</span>
 <b class="right ${r.saved<0?'bad':r.saved>0?'good':''}">${sign(r.saved,3)}</b><span class="right">${sign(r.psnr_delta,2)}</span></div>`).join('')}
 <div class="footnote">节省时间为 SGLang 减去 Omni。ΔPSNR 为 Omni 减去 SGLang 的参考视频分数，单位 dB。前三条仅用于快速筛选。</div></section>`;
}

const cellId=r=>[r.model,r.gpu,r.cards].join('-');
function seriesFor(rows){
 const candidates=rows.filter(r=>groupState(r)==='scored'&&Number.isFinite(baselineChange(r.arms)));
 const choices=[['history',state.study==='h3'?'H200 ×4':'H200 ×8'],...candidates.map(r=>[cellId(r),card(r)])];
 const r=candidates.find(r=>cellId(r)===state.series);
 const series=!r?journey.find(j=>j.model===state.study&&j.scope===+state.samples):{
    model:r.model,gpu:r.gpu,cards:r.cards,scope:3,live:true,
    points:r.arms.map((a,i)=>({stage:'P4',title:i?experimentNames[cellId(r)][0]:'本轮基线',note:i?experimentNames[cellId(r)][1]:'相同物理卡、输入和预热流程。',repeat:false,seconds:a.median,psnr:a.psnr,at:null}))
 };
 return {series,options:tabs('series',choices,r?cellId(r):'history')};
}
const pointNumber=i=>String(i+1).padStart(2,'0');
function sinceStart(v){
 return Math.abs(v)>0&&Math.abs(v)<.005?'变化不到 0.01%':sign(v)+'%';
}
function cumulative(series){
 const pts=series.points,first=pts[0].seconds;
 const gains=pts.map(p=>100*(1-p.seconds/first));
 let peak=0;
 const best=gains.map(g=>peak=Math.max(peak,g));
 const sel=state.point==='last'?pts.length-1:Math.max(0,Math.min(pts.length-1,Number(state.point)));
 const span=Math.max(peak,-Math.min(...gains));
 const step=span<=0.4?0.1:span<=1?0.25:span<=2?0.5:span<=4?1:span<=8?2:span<=12?3:Math.ceil(span/4);
 const ceil=step*4,lower=Math.min(0,Math.floor(Math.min(...gains)/step)*step);
 const x=i=>i*100/(pts.length-1), y=g=>(ceil-g)*100/(ceil-lower);
 const curve=gains.map((g,i)=>[x(i),y(g)].join(',')).join(' ');
 const record=best.map((g,i)=>`${i?'H'+x(i)+' V':'M0 '}${y(g)}`).join(' ');
 const ticks=[];
 for(let i=0;i<=Math.round((ceil-lower)/step);i++)ticks.push(+((lower+i*step).toFixed(2)));
 const chosen=pts[sel],latest=pts.at(-1), top=pts[best.indexOf(peak)];
 const metric=(name,value,extra,cls='')=>`<div><span>${name}</span><b class="number ${cls}">${value}</b><small>${extra}</small></div>`;
 return `<section class="panel evolution">
  <div class="section-heading"><h2>${model(series.model)} · ${card(series)} <small>累计时延降幅</small></h2>
   ${series.live?'<span class="meta">3 条 · 同卡双版本</span>':tabs('samples',[['20','完整 20 条'],['3','前三条']],state.samples)}</div>
  <div class="trend-stats">
   ${metric('初始基线',num(first)+' s',pts[0].stage+' · 首版')}
   ${metric('最新实测',num(latest.seconds)+' s',latest.stage+(latest.repeat?' · 复测':' · 候选'))}
   ${metric('最新累计降幅',num(gains.at(-1),2)+'%',`${first>=latest.seconds?'节省':'增加'} ${num(Math.abs(first-latest.seconds))} s`,gains.at(-1)>=0?'good':'bad')}
   ${metric('历史最大降幅',num(peak,2)+'%',`${top.stage} · ${num(top.seconds)} s`)}
  </div>
  <div class="chart-key"><span>较首版降幅</span><span>截至当次的最佳值</span><span>按实测顺序</span></div>
  <div class="trend-plot">
   ${ticks.map(g=>`<div class="tick" style="top:${y(g)}%"><span>${g}%</span></div>`).join('')}
   <svg class="trend-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="0,${y(0)} ${curve} 100,${y(0)}" fill="var(--omni)" fill-opacity=".065" stroke="none"/>
    <polyline points="${curve}" fill="none" stroke="var(--omni)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    <path d="${record}" fill="none" stroke="var(--blue)" stroke-width="1.8" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>
   </svg>
   ${pts.map((p,i)=>`<button class="chart-point" aria-label="${pointNumber(i)} ${html(p.title)}，降幅 ${num(gains[i],2)}%" aria-pressed="${sel===i}" data-key="point" data-value="${i}" style="left:${x(i)}%;top:${y(gains[i])}%"><span></span></button>
    <span class="x-tick ${sel===i?'chosen':''}" style="left:${x(i)}%">${pointNumber(i)}</span>`).join('')}
  </div>
  <div class="trend-selected" aria-live="polite"><span><b>${pointNumber(sel)}　${html(chosen.title)}</b> · ${num(chosen.seconds)} s</span>
    <span>较首版 ${sinceStart(-gains[sel])}　${Number.isFinite(chosen.psnr)?'PSNR '+num(chosen.psnr,2)+' dB':''}</span></div>
  <div class="footnote">累计降幅 = 1 − 本次中位数 ÷ 首版中位数。${series.live?'当前为同卡双版本三条短测。':series.model==='h3'?'末次换机复测，部分版本是独立分支。':'不同阶段使用过不同的物理卡。'}${series.live?'':'跨节点差异也会影响时延，不能将各次收益相加。'}</div>
 </section>`;
}
const experimentNames={
 'h3-A100-8':['采样同步','TP2 / U4，比较同步补丁前后'],
 'h3-H200-8':['八卡注意力','U8，移除四卡专用的收集步骤'],
 'h3-B200-8':['采样同步','TP1 / U8，检查八卡回归'],
 'wan22-B300-4':['四卡运行时升级','CFG2 / U2，稳定版与开发版'],
 'wan22-B300-8':['八卡运行时升级','CFG2 / U4，稳定版与开发版'],
 'wan22-B200-8':['八卡运行时升级','CFG2 / U4，稳定版与开发版'],
 'wan22-H100-8':['显式编译','CFG2 / U4，检查注意力内核']
};
function runningCard(r){
 const [name,note]=experimentNames[cellId(r)]||['端到端短测','每个版本测三条'];
 const candidate=r.arms.find(a=>a.name!=='base'),base=r.arms.find(a=>a.name==='base');
 const d=baselineChange(r.arms);
 const k=rowId(r),open=k===state.opened;
 return `<article class="panel active-case ${open?'is-open':''}">
 <button class="case-toggle" data-open="${html(k)}" aria-expanded="${open}">
 <span class="between"><b>${model(r.model)} · ${card(r)}</b>${statusPill(r)}</span>
 <strong>${html(name)}</strong><span class="case-note">${html(note)}</span>
 <span class="between run-value"><b>${base?num(base.median)+' / ':''}${num(candidate?.median)} s</b>
 ${d!==null?`<span class="difference ${d<0?'gain':d>0?'loss':''}">${sign(d)}%</span>`:`<small>${base?'待对照':'仅候选'}</small>`}</span>
 <span class="between case-meter"><span>${segments(r.done,r.total,true)} ${r.done}/${r.total} 条</span>
 <span>${Number.isFinite(candidate?.psnr)?'PSNR '+num(candidate.psnr,2)+' dB':'待评分'}　${open?'−':'+'}</span></span>
 </button>${open?details(r):''}</article>`;
}
function caseView(){
 const rows=data.experiments.filter(r=>r.model===state.study).sort(byCard);
 const {series,options}=seriesFor(rows);
 const pts=series.points;
 const sel=state.point==='last'?pts.length-1:Number(state.point);
 return title('优化案例','端到端时延中位数 <i>·</i> BF16 <i>·</i> 并发 1',tabs('study',models.slice(1),state.study))+
 options.replace('class="switch"','class="switch series-options"')+cumulative(series)+`<div class="cases-header"><h2>本轮更新</h2><span>每版 3 条 · 基线 / 候选 · 通过评分的双版本可切换到上方趋势图</span></div>
 <div class="case-cards current-cards">${rows.map(runningCard).join('')}</div>
 <div class="cases-header"><h2>优化记录</h2><span>${card(series)} · ${series.scope===20?'完整 20 条':'前三条'} · 选择卡片定位趋势点</span></div>
 <div class="case-cards historical">${pts.map((p,i)=>{
  const change=100*(p.seconds/pts[0].seconds-1);
  const quality=dual(p.psnr,pts[0].psnr)?p.psnr-pts[0].psnr:null;
  return `<button class="panel historic" aria-pressed="${i===sel}" data-key="point" data-value="${i}">
   <span class="between"><span class="stage-id">${pointNumber(i)} · ${p.stage}${p.repeat?' · 复测':''}</span><small>${p.at?p.at.slice(5):'本轮'}</small></span>
   <strong>${html(p.title)}</strong><span class="case-note">${html(p.note)}</span>
   <span class="between run-value"><b>${num(p.seconds)} s</b>${i?`<span class="difference ${change<0?'gain':change>0?'loss':''}">${sinceStart(change)}</span>`:'<small>初始基线</small>'}</span>
   <span class="case-psnr">${quality===null?'暂无参考评分':`PSNR ${num(p.psnr,2)} dB${i?' · 较首版 '+sign(quality,2)+' dB':''}`}</span>
   </button>`;
 }).join('')}</div>`;
}

let publicBoard=reference,boardState='waiting',lastBoardTry=0;
const boardFeed='https://raw.githubusercontent.com/lishunyang12/vgx-omni-dashboard/vgx/leaderboard.json';
function validBoard(d){
 if(!d||!Number.isFinite(Date.parse(d.at))||Date.parse(d.at)>Date.now()+600000||!Array.isArray(d.rows)||d.rows.length<publicBoard.rows.length||d.rows.length>48)return false;
 const keys=new Set();
 for(const r of d.rows){
  if(!['h3','wan22'].includes(r.model)||!hardware.includes(r.gpu)||![1,2,4,8].includes(r.cards)||typeof r.layout!=='boolean'||keys.has(cellId(r))||!(r.omni||r.sgl))return false;
  keys.add(cellId(r));
  for(const engine of [r.omni,r.sgl]){
   if(engine===null)continue;
   if(!/^[0-9]{10,14}$/.test(engine.run)||!/^([0-9a-f]{8})$/.test(engine.version)||!/^\d{4}-\d\d-\d\d$/.test(engine.date))return false;
   if(![engine.p50_s,engine.p90_s,engine.video_s_per_hour].every(v=>Number.isFinite(v)&&v>0))return false;
   if(engine.energy_kj!==null&&(!Number.isFinite(engine.energy_kj)||engine.energy_kj<=0))return false;
  }
 }
 return publicBoard.rows.every(r=>keys.has(cellId(r)));
}
async function pullBoard(force=false){
 if(boardState==='fetching'||!force&&(state.view!=='public'||Date.now()-lastBoardTry<60000))return;
 lastBoardTry=Date.now();
 boardState='fetching';
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);
 try{
  const r=await fetch(boardFeed+'?t='+(force?Date.now():Math.floor(Date.now()/60000)),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal});
  if(!r.ok)throw Error();
  const d=await r.json();
  if(!validBoard(d))throw Error();
  if(Date.parse(d.at)>=Date.parse(publicBoard.at))publicBoard=d;
  boardState='ready';
 }catch{boardState='failed'}
 finally{clearTimeout(timer);if(state.view==='public')draw()}
}
function boardTime(){
 const at=Date.parse(publicBoard.at);
 const stale=Date.now()-at>3600000;
 const failed=boardState==='failed',pending=boardState==='waiting'||boardState==='fetching';
 $('live').className=stale||failed?'warn':'ok';
 $('live').textContent=failed?'保留快照':stale?'榜单延迟':pending?'检查榜单':'榜单同步';
 $('time').textContent=hour(at/1000)+' PT';
 $('foot').textContent='榜单核验时间 '+publicBoard.at.slice(0,16).replace('T',' ')+' UTC · 约每 15 分钟检查上游';
 const warnings=[];
 if(failed||stale)warnings.push('最新榜单暂未同步，显示最近一次通过校验的榜单。');
 if(offline||(!data.terminal&&Math.abs(Date.now()/1000-data.at)>420))warnings.push('本地实验进度可能延迟。');
 $('warning').textContent=warnings.join('　');
 $('warning').hidden=!warnings.length;
}
function matchedPoint(r){
 const pair=data.pairs.find(p=>p.model===r.model&&r.gpu==='H200'&&p.cards===r.cards);
 const ex=data.experiments.find(e=>cellId(e)===cellId(r));
 if(pair?.verified)return {category:'complete',label:'同卡完成',description:'两端均已核验 20 条',pair};
 if(ex){
  if(groupState(ex)==='scored')return {category:'complete',label:'短测完成',description:'Omni · '+ex.done+'/'+ex.total+' 条实测',ex};
  if(groupState(ex)==='error')return {category:'problem',label:'待复核',description:'运行异常，等待复核',ex};
  if(groupState(ex)==='waiting')return {category:'waiting',label:'排队中',description:'等待资源分配',ex};
  return {category:'running',label:'进行中',description:'实测 '+ex.done+'/'+ex.total+' 条',ex};
 }
 return {category:'unstarted',label:r.gpu==='MI355X'?'需 ROCm':'未测试',description:r.gpu==='MI355X'?'需 ROCm 环境，本轮未测试':'本轮未安排端到端测试'};
}
function pointSummary(rows){
 const statuses=rows.map(r=>matchedPoint(r).category);
 const labels=[['complete','已测'],['running','进行中'],['waiting','排队'],['problem','待复核'],['unstarted','未测']];
 return `<div class="point-summary"><span>本地状态 · ${rows.length} 个点</span>${labels.map(([c,s])=>{
  const n=statuses.filter(v=>v===c).length;
  return n?`<span class="coverage ${c}">${s} <b>${n}</b></span>`:'';
 }).join('')}<span class="meta">进度 ${hour(data.at)} PT</span></div>`;
}
function localLink(r){
 const item=matchedPoint(r);
 const button=item.pair?`<button class="plain" data-whole="${r.model}">查看同卡对照</button>`:
  item.ex?`<button class="plain" data-jump="${html(rowId(item.ex))}">查看本轮详情</button>`:'';
 return `<div class="local-status"><span class="coverage ${item.category}">${item.label}</span><p>${item.description}</p>${button}</div>`;
}

function publicView(){
 const rows=publicBoard.rows;
 const k=state.metric;
 const [label,unit,up]=metrics[k];
 const gap=r=>dual(r?.omni?.[k],r?.sgl?.[k])&&r.sgl[k]>0?100*(r.omni[k]/r.sgl[k]-1):null;
 const better=g=>up?g>0:g<0;
 const present=rows.filter(r=>gap(r)!==null);
 const chosen=rows.find(r=>cellId(r)===state.cell)||rows[0];
 const version=(r,n)=>{
  if(!r)return '<div><h3>'+n+'</h3><p>暂无同口径数据</p></div>';
  return `<div><h3>${n}</h3><b>${num(r[k],2)}</b><small>${unit}</small><p>${html(r.date)}<br>TP${html(r.tp)} / U${html(r.u)}<br><code>${html(r.version)}</code><br>${r.qualified?'发布合格':'发布待验收'}</p>
  <a href="https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(r.run)}" target="_blank" rel="noreferrer">查看运行</a></div>`;
 };
 const cell=r=>{
  if(!r)return '<div class="cell unlisted">无榜单</div>';
  const g=gap(r),color=better(g)?'var(--green)':'var(--coral)';
  const active=chosen===r, point=matchedPoint(r);
  return `<button aria-pressed="${active}" class="cell ${active?'active':''}" data-key="cell" data-value="${cellId(r)}" aria-label="${model(r.model)} ${card(r)} ${point.label} ${g===null?'单侧数据':sign(g)+'%'}"
  style="${g!==null?'color:'+color+';background:color-mix(in srgb,'+color+' '+Math.min(22,5+Math.abs(g)*.62)+'%,var(--white))':''}">
  <b>${g===null?r.omni&&r.sgl?'未核验':'缺一侧':sign(g)+'%'}</b><small>${num(r.omni?.[k],2)} / ${num(r.sgl?.[k],2)}</small><span class="coverage ${point.category}">${point.label}</span></button>`;
 };
 const matrix=[];
 for(const m of ['h3','wan22']){
  const subset=rows.filter(r=>r.model===m);
  const comparable=subset.filter(r=>gap(r)!==null);
  matrix.push(`<div class="matrix-group">${logo({model:m})}<small>Omni 领先 ${comparable.filter(r=>better(gap(r))).length} / ${comparable.length}</small></div>`);
  for(const gpu of hardware){
   matrix.push(`<div class="model-head">${html(gpu)}</div>`+
    [1,2,4,8].map(n=>cell(subset.find(r=>r.gpu===gpu&&r.cards===n))).join(''));
  }
 }
 return title('VGX 榜单与测试点','榜单核验 '+html(publicBoard.at.slice(0,16).replace('T',' '))+' UTC <i>·</i> BF16 <i>·</i> 并发 1',
 tabs('metric',Object.entries(metrics).map(([key,v])=>[key,v[0]]),k))+pointSummary(rows)+
 `<div class="cols"><div class="panel"><div class="heading"><h2>${label} · ${unit}</h2><div class="legend"><b class="good">Omni 领先 ${present.filter(r=>better(gap(r))).length} / ${present.length}</b><span>${up?'越高':'越低'}越好</span></div></div>
 <div class="matrix"><span></span>${[1,2,4,8].map(n=>'<div class="colhead">'+n+' 卡</div>').join('')}${matrix.join('')}</div>
 <div class="footnote">差距 = Omni ÷ SGLang − 1。数值依次为 Omni / SGLang。未测试指本轮尚无端到端结果，无榜单表示没有匹配的公开记录。</div></div>
 <aside class="panel focus"><div class="heading"><h2>${model(chosen.model)} · ${card(chosen)}</h2>
 ${gap(chosen)===null?tag('grey','缺少配对'):`<span class="tag ${better(gap(chosen))?'green':'red'}">${sign(gap(chosen))}%</span>`}</div>
 <div class="padded"><p>${label} · ${unit}</p><div class="vers">${version(chosen.omni,'Omni')}${version(chosen.sgl,'SGLang')}</div>
   ${chosen.layout||!chosen.sgl||!chosen.omni?'':'<div class="note">两端的并行配置不同。</div>'}
 ${localLink(chosen)}<p>数值取自双方最新的 20 条公开测量。节点和版本可能不同。格内状态来自本轮本地实验，不参与榜单计算。</p>
 <p class="space"><a href="https://inferencex.semianalysis.com/vgx" target="_blank" rel="noreferrer">InferenceX VGX</a></p></div></aside></div>`;
}
function draw(){
 if(state.view==='public')pullBoard();
 const focused=document.activeElement;
 const oldKey=focused?.dataset?.key||null,oldVal=focused?.dataset?.value,oldRun=focused?.dataset?.open;
 document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===state.view);b.setAttribute('aria-current',b.dataset.view===state.view?'page':'false')});
 $('screen').innerHTML=state.view==='live'?liveView():state.view==='cases'?caseView():
   state.view==='review'?VgxReview.render(data,state,{html,num,sign,card,model,title,tag,tabs,groupState,experimentNames,byCard}):
   state.view==='pairs'?pairView():publicView();
 if(oldKey||oldRun){
  const btn=[...$('screen').querySelectorAll('button')].find(el=>
            oldRun?el.dataset.open===oldRun:el.dataset.key===oldKey&&el.dataset.value===oldVal);
  if(btn)btn.focus({preventScroll:true});
 }
 fresh();
}
function fresh(){
 if(state.view==='public'&&publicBoard){boardTime();return}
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
    Array.isArray(r.arms)&&r.arms.length===fixed.arms.length&&r.arms.every((a,j)=>a.name===fixed.arms[j].name&&Array.isArray(a.samples)&&a.samples.every(Number.isFinite))&&VgxReview.valid(r);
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
window.addEventListener('hashchange',()=>{
 state.view=viewFromURL();state.trial=trialFromURL();state.reviewFilter='all';draw();
 if(state.trial)document.querySelector('.trial-detail')?.scrollIntoView({block:innerWidth<=820?'start':'nearest'});
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b)return;
 if(b.id==='refresh'){if(state.view==='public')pullBoard(true);$('refresh').classList.add('busy');pull(true);return}
 const a=b.dataset;
 if(a.view){state.view=a.view;if(a.view==='review'){state.trial='';state.reviewFilter='all'}}
 else if(a.trend){
  state.study=a.trend.split('-')[0];state.series=a.trend;state.point='last';state.opened=null;state.view='cases';
 }
 else if(a.key==='reviewFilter'){state.reviewFilter=a.value;state.trial=''}
 else if(a.jump){state.view='live';state.opened=a.jump;state.filter='all'}
 else if(a.key==='study'||a.key==='series'||a.key==='samples'){
  if(a.key==='study'){state.series='history';state.opened=null}
  state[a.key]=a.value;state.point='last';
 }
 else if(a.pair||a.whole){state.view='pairs';state.which=a.pair||a.whole;state.scope=a.whole?'full':'prefix'}
 else if(a.review)state.opened=a.review;
 else if(a.open)state.opened=state.opened===a.open?null:a.open;
 else if(a.key)state[a.key]=a.value;
 else return;
 draw();
 if(a.key==='trial'||a.key==='reviewFilter'){
   history.replaceState(null,'',state.trial?'#review/'+state.trial:'#review');
 }
 if(a.key==='trial'&&innerWidth<=820)document.querySelector('.trial-detail')?.scrollIntoView();
 if(a.pair||a.whole||a.view||a.jump||a.trend){
   const target='#'+sections[state.view];
   if(location.hash!==target)history.pushState(null,'',target);
   window.scrollTo(0,0);
 }
 if(a.key==='point'&&b.classList.contains('historic'))document.querySelector('.evolution')?.scrollIntoView({block:'start'});
 if(a.review||a.jump){
  const row=[...document.querySelectorAll('[data-open]')].find(el=>el.dataset.open===(a.review||a.jump));
  row?.scrollIntoView({block:'center'});row?.focus({preventScroll:true});
 }
 if(a.key==='cell'&&innerWidth<991)document.querySelector('.focus')?.scrollIntoView({block:'nearest'});
});
draw();pull();
if(state.trial&&innerWidth<=820)document.querySelector('.trial-detail')?.scrollIntoView();
setInterval(()=>{if(!document.hidden){if(!data.terminal)pull();pullBoard()}fresh()},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){pull();pullBoard()}});
})();
