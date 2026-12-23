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
const metrics={'p50_s':['p50','s',false],'p90_s':['p90','s',false],'video_s_per_hour':['Throughput','video s/h',true],'energy_kj':['Energy','kJ/video',false]};
const names={base:'Baseline',sync:'Candidate',nightly:'Candidate'};
function baselineChange(arms){
 const ref=arms.find(a=>a.name==='base'), candidate=arms.find(a=>a.name!=='base');
 if(!dual(ref?.median,candidate?.median)||ref.median<=0)return null;
 return 100*(candidate.median/ref.median-1);
}
let data=fallback, pending=false, synced=false, offline=false;
const feed='https://raw.githubusercontent.com/lishunyang12/vgx-omni-dashboard/live/progress.json';
const rowId=r=>[r.model,r.gpu,r.cards].join('-');
const hasFollowup=r=>data.followups?.some(f=>cellId(f)===cellId(r));
function reviewLink(r){
 if(r.arms.length===1&&hasFollowup(r))return `${allocation(r)}<a class="review-link" href="#review/${cellId(r)}">Review same-GPU follow-up →</a>`;
 const decision=VgxReview.evaluate(r,groupState(r));
 return `${allocation(r)}<a class="review-link" href="#review/${cellId(r)}"><span>${html(decision.label)}</span>Review run →</a>`;
}
function details(r){
 const a=r.arms;
 const scale=Math.max(1,...a.flatMap(x=>x.samples));
 const arm=a.map(x=>`<div class="arm"><div class="between"><b>${names[x.name]}</b><span class="meta">${x.warm?'Warm':'Warmup pending'} · ${x.done}/3</span></div>
 ${x.samples.map((s,i)=>`<div class="sample"><span>Sample ${i+1}</span><span class="track"><i style="width:${pct(s,scale)}%"></i></span><b>${num(s)} s</b></div>`).join('')||'<p>Waiting for measurements</p>'}
 ${Number.isFinite(x.median)?`<p>Median ${num(x.median)} s ${Number.isFinite(x.psnr)?' · PSNR '+num(x.psnr,2)+' dB':''}</p>`:''}</div>`).join('');
 const diff=baselineChange(a);
 const summary=diff!==null?`Latency vs Omni baseline on the same GPUs <b class="${diff<0?'good':diff>0?'bad':''}">${sign(diff)}%</b>`:
    a.length>1?'Latency change appears after three samples per version.':hasFollowup(r)?'Earlier candidate only. The follow-up times both versions separately.':'Candidate only. A same-GPU baseline is still needed.';
 return `<div class="detail"><div class="arms">${arm}</div><p>${summary}</p>${reviewLink(r)}</div>`;
}
function groupState(r){
 if(r.state==='error')return 'error';
 if(r.verified)return 'scored';
 if(r.state==='pending')return 'waiting';
 return 'active';
}
const shortPhase=r=>VgxReview.phase(r);
const privateNotes=()=>'';
const models=[['all','All'],['h3','H3'],['wan22','Wan2.2']];
const hardware=['A100','H100','H200','B200','B300','MI355X'];
const byCard=(a,b)=>hardware.indexOf(a.gpu)-hardware.indexOf(b.gpu)||a.cards-b.cards;
const selected=r=>state.filter==='all'||r.model===state.filter;

function progressOverview(rows){
 const amount=totals(rows,'done'),total=totals(rows,'total');
 const stage=rows.map(groupState);
 const count=s=>stage.filter(x=>x===s).length;
 const metric=(label,value,cls='')=>`<div class="summary-metric ${cls}"><span>${label}</span><b class="number">${value}</b></div>`;
 return `<section aria-label="Screening progress" class="summary-bar panel">
   <div class="summary-main"><div class="between"><span>Initial screen · timed requests</span><strong>${num(pct(amount,total),1)}%</strong></div>
    <div class="summary-track"><b class="number">${amount}<small> / ${total}</small></b>${segments(amount,total)}</div></div>
   <div class="summary-counts">
   ${metric('Runs scored',count('scored')+'<small> / '+rows.length+'</small>','scored')}
   ${metric('Running',count('active'))}
   ${metric('Queued',count('waiting'))}
   ${count('error')?metric('Review',count('error'),'bad'):''}</div>
 </section>`;
}
function statusPill(r){
 const s=groupState(r);
 if(s==='error')return tag('red','Review');
 if(s==='scored')return tag('green','Scored');
 if(s==='waiting')return tag('grey','Queued');
 if(r.done===r.total)return tag('blue','Scoring');
 return tag('blue',shortPhase(r));
}
function runRow(r){
 const id=rowId(r), open=state.opened===id;
 const base=r.arms.find(a=>a.name==='base'), test=r.arms.find(a=>a.name!=='base');
 const diff=baselineChange(r.arms);
 const delta=diff!==null?`<b class="difference ${diff<0?'gain':diff>0?'loss':''}">${sign(diff)}%</b>`:
  !base?'<span class="no-ref">No baseline</span>':'<span class="missing">—</span>';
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
   <div class="model-divider">${logo({model:m})}<small>${items.filter(r=>groupState(r)==='scored').length} / ${items.length} Scored</small></div>
   ${items.map(runRow).join('')}</section>`;
 }).join('');
 return `<section class="panel shortlist">
  <div class="section-heading"><h2>Initial Omni tests</h2><span class="meta">3 samples each · median seconds</span></div>
  <div class="run-head"><span>GPU</span><span>Status</span><span>Samples</span><span class="right">Baseline</span><span class="right">Candidate</span><span class="right">Change</span><span></span></div>
  ${groups}
  <div class="footnote">Negative means lower latency. Expand any row for individual samples, quality and GPU time.</div>
 </section>`;
}
function compactPair(p){
 const d=p.full;
 const badge=d?`<strong class="${d.gap<0?'good':d.gap>0?'bad':''}">${sign(d.gap,3)}%</strong>`:tag('amber','Unverified');
 return `<button class="compact-pair" data-whole="${html(p.model)}" aria-label="${model(p.model)} H200 ×${p.cards} full comparison">
  <span class="pair-top"><b>${model(p.model)} <span>H200 ×${p.cards}</span></b>${badge}</span>
  <span class="pair-scores"><span>Omni <b>${d?num(d.omni)+' s':p.omni_done+'/20'}</b></span><span>SGLang <b>${d?num(d.sgl)+' s':p.sgl_done+'/20'}</b></span></span>
  ${d?`<span class="wins"><span class="win-strip" aria-hidden="true">${p.cases.map(c=>`<span class="${c.omni<c.sgl?'win':c.omni>c.sgl?'lose':''}"></span>`).join('')}</span><span>Omni faster on ${d.faster}/${d.count}</span></span>`:''}
 </button>`;
}
function followups(rows){
 const notes=[];
 for(const r of rows.slice().sort(byCard)){
   const base=r.arms.find(a=>a.name==='base'),test=r.arms.find(a=>a.name!=='base');
   const add=(label,priority)=>notes.push({r,label,priority});
   if(groupState(r)==='error'){add('Check timing and scoring',0);continue}
   if(!r.verified)continue;
   if(!base)add('Run the baseline on the same GPUs',3);
   if(baselineChange(r.arms)>0)add('Slower candidate. Retest.',1);
   const decision=VgxReview.evaluate(r,groupState(r));
   const worst=decision.pairs[decision.worst]?.psnr;
   if(worst<0)add(`Sample ${decision.worst+1} lost ${num(-worst,4)} dB PSNR`,2);
   else if(dual(base?.psnr,test?.psnr)&&base.psnr-test.psnr>=.001)
     add(`Median PSNR fell by ${num(base.psnr-test.psnr)} dB`,2);
 }
 if(!notes.length)return '';
 return `<section class="panel reviews"><div class="section-heading"><h2>Review</h2><span class="counter">${notes.length}</span></div>
 ${notes.sort((a,b)=>a.priority-b.priority).map(({r,label})=>`<a href="#review/${cellId(r)}" class="review">
   <span><b>${model(r.model)}</b> · ${card(r)}</span><span>${html(label)}</span>
 </a>`).join('')}</section>`;
}
function duration(seconds){
 if(!Number.isSafeInteger(seconds)||seconds<0)return '—';
 const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60;
 return [h?h+'h':'',h||m?m+'m':'',s+'s'].filter(Boolean).join(' ');
}
const hours=s=>Number.isSafeInteger(s)&&s>=0?num(s/3600,2):'—';
const costOf=r=>VgxReview.costOf(data,r);
function allocation(r){
 const c=costOf(r)||{};
 return `<div class="allocation"><span>Queue <b>${duration(c.wait_s)}</b></span><span>GPU run <b>${duration(c.run_s)}</b></span><span>GPU-hours <b>${hours(c.gpu_s)}</b></span>
 ${c.shared?'<small>Shared allocation. Includes both models and counts once in the total.</small>':''}</div>`;
}
function costCard(){
 const u=data.usage||{},t=u.tokens;
 const tokens=t&&[t.fresh,t.output,t.cached,t.at].every(x=>Number.isSafeInteger(x)&&x>=0);
 const count=n=>n.toLocaleString('en-US');
 const total=tokens?t.fresh+t.output+t.cached:0;
 return `<section class="panel costs"><div class="section-heading"><h2>Round usage</h2><small>All models</small></div>
 <div class="cost-items">
 <div><span>Elapsed time</span><strong>${duration(u.wall_s)}</strong></div>
 <div><span>GPU-hours</span><strong>${hours(u.gpu_s)}</strong></div></div>
 <p>${Number.isSafeInteger(u.prior_gpu_s)?`Includes ${hours(u.prior_gpu_s)} GPU-hours from earlier attempts. Queue time uses no GPUs.`:'Waiting for allocation timings.'}</p>
 <div class="tokens"><div class="between"><b>Codex tokens</b><strong>${tokens?count(total):'Unavailable'}</strong></div>
 ${tokens?`<div class="token-bar" aria-hidden="true">${[t.cached,t.fresh,t.output].map(v=>`<i style="flex-grow:${v}"></i>`).join('')}</div>
 ${['Cached input','New input','Output'].map((name,i)=>`<div class="between token-row"><span>${name}</span><b>${count([t.cached,t.fresh,t.output][i])}</b></div>`).join('')}
 <p>Main thread since this round began. Excludes subagents. Updated ${hour(t.at)} PT.</p>`:'<p>No usage receipt for this snapshot.</p>'}
 </div></section>`;
}
function todoPlan(rows){
 const cards=rows.slice().sort(byCard).map(r=>({r,...VgxReview.evaluate(r,groupState(r))}));
 const chip=({r,delta,group,worst,pairs})=>{
   let label=VgxReview.phase(r);
   const cost=costOf(r);
   if(cost&&group==='open')label+=' · '+duration(groupState(r)==='waiting'?cost.wait_s:cost.run_s);
   if(group==='single')label=num(r.arms.at(-1).median,2)+' s';
   if(group==='paired')label=delta===0?'No change':num(Math.abs(delta),2)+'% '+(delta<0?'less':'more')+' time';
   if(group==='blocked')label='Check failure';
   const tip=worst>=0&&pairs[worst].psnr<0?`Check sample ${worst+1} · ΔPSNR ${sign(pairs[worst].psnr,4)} dB`:'Open experiment review';
   return `<a href="#review/${cellId(r)}" title="${tip}">${model(r.model)} ${card(r)} <span>${html(label)}</span></a>`;
 };
 const list=[];
 const add=(name,description,items)=>{if(items.length)list.push([name,description,items.map(chip).join('')])};
 const open=cards.filter(t=>t.group==='open'||t.group==='blocked');
 add(open.some(t=>t.group==='blocked')?'Resolve failed runs':'Finish the current tests',
  open.some(t=>t.group==='blocked')?'Check the failed stage before another run.':'Each version needs three videos and a quality score. Open a run to see its progress.', open);
 add('Measure the missing baselines','Run the original Omni version on the same GPUs to find out whether the change helped.',cards.filter(t=>t.group==='single'));
 add('Check quality and repeat the comparison','The percentages compare two Omni versions. Check the flagged samples, restart the service and run the candidate first.',cards.filter(t=>t.group==='paired'));
 list.push(['Compare with SGLang','Run both engines on the same GPUs and inputs after the quality check. Only the earlier H200 tests have this comparison.','<a href="#compare">H200 results →</a><a href="#vgx">Public VGX results →</a>']);
 return `<section class="panel todo-plan"><div class="section-heading"><h2>What to do next</h2><small>In priority order</small></div>
 <ol>${list.map(([label,body,links],i)=>`<li><span class="todo-number">${i+1}</span><div><h3>${label}</h3><p>${body}</p><div class="todo-links">${links}</div></div></li>`).join('')}</ol></section>`;
}
function currentTests(){
 const lookup={
   'h3-sampling-main':'H3 sampler on main',
   'wan-cpu-media':'Wan CPU video conversion',
   'h3-cudnn':'H3 DiT cuDNN attention',
   'wan-cudnn':'Wan self-attention with cuDNN'
 };
 const states={queued:'Queued',running:'Running',scoring:'Scoring',done:'Scored',failed:'Needs attention',checking:'Checking'};
 const rows=Array.isArray(data.focus)?data.focus.filter(r=>r&&Object.hasOwn(lookup,r.id)&&selected(r)):[];
 if(!rows.length)return '';
 const comparison=([base,candidate])=>`${num(base)} s → ${num(candidate)} s · ${sign(100*(candidate/base-1))}%`;
 return `<section class="panel followup-panel" aria-label="Current optimization tests">
 <div class="section-heading"><h2>Current optimization tests</h2><small>Local A/B</small></div>
 <div class="followup-grid">${rows.map(r=>{
   const d=r.state==='done'?r.result:null;
   const detail=d&&Array.isArray(d.latency)&&d.latency.length===2&&d.latency.every(v=>Number.isFinite(v)&&v>0)
      ?d.fast_path===false?'Fast path did not run.':comparison(d.latency):'';
   const reverse=d?.reverse?.length===2&&d.reverse.every(v=>Number.isFinite(v)&&v>0)
      ?`<div>Reverse order · ${comparison(d.reverse)}</div>`:'';
   const parity=d&&Number.isInteger(d.identical)&&Number.isInteger(d.count)
      ?`<small>MP4 hash matches ${d.identical}/${d.count}</small>`:'';
   return `<article><div class="between"><h3>${lookup[r.id]}</h3><b>${Object.hasOwn(states,r.state)?states[r.state]:'Checking'}</b></div>
   <div class="followup-arms">${card(r)}${detail?` · ${detail}`:''}</div>${reverse}${parity}</article>`;
 }).join('')}</div></section>`;
}

function liveView(){
 const rows=data.experiments.filter(selected);
 const latest=VgxReview.currentRows(data).filter(selected);
 const helpers={num,sign,card,model,groupState,statusPill,allocation,segments};
 const extra=VgxReview.followupPanel((data.followups||[]).filter(selected),helpers);
 const gelu=data.gelu&&selected(data.gelu)?VgxReview.geluPanel(data.gelu,helpers):'';
 const pairs=data.pairs.filter(selected);
 return title('Optimization progress','Beat SGLang on video latency while preserving picture and audio quality.',tabs('filter',models,state.filter))+
 currentTests()+extra+gelu+progressOverview(rows)+`<div class="overview-columns roadmap">${todoPlan(latest)}${costCard()}</div>
 <div class="overview-columns">${shortlist(rows)}
 <aside class="rail">${pairs.length?`<section class="panel head-to-head">
 <div class="section-heading"><h2>Omni vs SGLang</h2><span class="meta">Earlier · 20 samples</span></div>
 ${pairs.map(compactPair).join('')}
 <div class="footnote">Both engines ran on the same H200 GPUs. A negative change means Omni took less time. Open a result to see each sample.</div></section>`:''}
 ${followups(latest)}${privateNotes()}</aside></div>`;
}
function bars(p,scope){
 const d=p[scope],isChosen=state.which===p.model;
 const label=scope==='full'?'All 20':'First 3';
 return `<button class="panel pair pick-pair ${isChosen?'selected':''}" data-key="which" data-value="${p.model}" aria-pressed="${isChosen}">
 <span class="pair-top"><b>${model(p.model)} <span>H200 ×${p.cards}</span></b>${d?`<strong class="${d.gap<0?'good':d.gap>0?'bad':''}">${sign(d.gap,3)}%</strong>`:tag('amber','Unverified')}</span>
 <span class="pair-scores"><span>Omni <b>${d?num(d.omni)+' s':p.omni_done+'/20'}</b></span><span>SGLang <b>${d?num(d.sgl)+' s':p.sgl_done+'/20'}</b></span></span>
 <span class="pair-foot">${label}${d?' · Omni faster on '+d.faster+' samples':''}</span>
 </button>`;
}
function qualitySummary(rows){
 const deltas=rows.map(r=>r.psnr_delta).filter(Number.isFinite);
 if(!rows.length||deltas.length!==rows.length)return '';
 return `<p class="quality-note">Omni scored higher on ${deltas.filter(v=>v>0).length}/${deltas.length} samples. Lowest PSNR difference ${sign(Math.min(...deltas),3)} dB.</p>`;
}

function pairView(){
 const p=data.pairs.find(x=>x.model===state.which)||data.pairs[0];
 const short=state.scope==='prefix';
 const rows=p.cases.slice(0,short?3:20).map(r=>({...r,saved:dual(r.sgl,r.omni)?r.sgl-r.omni:null}));
 const max=Math.max(.01,...rows.map(r=>Math.abs(r.saved||0)));
 const scope=tabs('scope',[['full','All 20'],['prefix','First 3']],state.scope);
 return title('Omni vs SGLang on H200','Same GPUs, inputs and seeds <i>·</i> Request to media download <i>·</i> s',scope)+
 `<div class="pair-grid">${data.pairs.map(z=>bars(z,state.scope,true)).join('')}</div>
 <section class="panel space"><div class="heading"><h2>${model(p.model)} · H200 ×${p.cards}</h2><span class="meta">Per sample · seconds</span></div>
 <div class="padded"><p>Omni ${p.omni_done}/20  SGLang ${p.sgl_done}/20  ${p.verified?'Scores and logs verified':'Verification pending'}</p>${qualitySummary(rows)}</div>
 <div class="case-grid table-head"><span>Sample</span><span class="right">Omni</span><span class="right">SGLang</span><span class="center">Slower / Faster</span><span class="right">Saved (s)</span><span class="right">ΔPSNR</span></div>
 ${rows.map((r,i)=>`<div class="case-grid"><span>${String(i+1).padStart(2,'0')}</span><span class="right">${num(r.omni)}</span><span class="right">${num(r.sgl)}</span>
 <span class="diverge">${r.saved!==null?`<i class="${r.saved<0?'neg':''}" style="${r.saved<0?'right':'left'}:50%;width:${Math.abs(r.saved)*50/max}%"></i>`:''}</span>
 <b class="right ${r.saved<0?'bad':r.saved>0?'good':''}">${sign(r.saved,3)}</b><span class="right">${sign(r.psnr_delta,2)}</span></div>`).join('')}
 <div class="footnote">Time saved is SGLang minus Omni. ΔPSNR is Omni minus SGLang against the same reference, in dB. The first three samples are for screening only.</div></section>`;
}

const cellId=r=>[r.model,r.gpu,r.cards].join('-');
function seriesFor(rows){
 const candidates=rows.filter(r=>groupState(r)==='scored'&&Number.isFinite(baselineChange(r.arms)));
 const choices=[['history',state.study==='h3'?'H200 ×4':'H200 ×8'],...candidates.map(r=>[cellId(r),card(r)])];
 const r=candidates.find(r=>cellId(r)===state.series);
 const series=!r?journey.find(j=>j.model===state.study&&j.scope===+state.samples):{
    model:r.model,gpu:r.gpu,cards:r.cards,scope:3,live:true,
    points:r.arms.map((a,i)=>({stage:'P4',title:i?experimentNames[cellId(r)][0]:'Current baseline',note:i?experimentNames[cellId(r)][1]:'Same GPUs, inputs and warmup procedure.',repeat:false,seconds:a.median,psnr:a.psnr,at:null}))
 };
 return {series,options:tabs('series',choices,r?cellId(r):'history')};
}
const pointNumber=i=>String(i+1).padStart(2,'0');
function sinceStart(v){
 return Math.abs(v)>0&&Math.abs(v)<.005?'Under 0.01% change':sign(v)+'%';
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
  <div class="section-heading"><h2>${model(series.model)} · ${card(series)} <small>Cumulative latency reduction</small></h2>
   ${series.live?'<span class="meta">3 samples per version · Same GPUs</span>':tabs('samples',[['20','All 20'],['3','First 3']],state.samples)}</div>
  <div class="trend-stats">
   ${metric('Baseline',num(first)+' s',pts[0].stage+' · First run')}
   ${metric('Latest run',num(latest.seconds)+' s',latest.stage+(latest.repeat?' · Retest':' · Candidate'))}
   ${metric('Current reduction',num(gains.at(-1),2)+'%',`${first>=latest.seconds?'Saved':'Added'} ${num(Math.abs(first-latest.seconds))} s`,gains.at(-1)>=0?'good':'bad')}
   ${metric('Best reduction',num(peak,2)+'%',`${top.stage} · ${num(top.seconds)} s`)}
  </div>
  <div class="chart-key"><span>Reduction vs. baseline</span><span>Best so far</span><span>In run order</span></div>
  <div class="trend-plot">
   ${ticks.map(g=>`<div class="tick" style="top:${y(g)}%"><span>${g}%</span></div>`).join('')}
   <svg class="trend-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="0,${y(0)} ${curve} 100,${y(0)}" fill="var(--omni)" fill-opacity=".065" stroke="none"/>
    <polyline points="${curve}" fill="none" stroke="var(--omni)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    <path d="${record}" fill="none" stroke="var(--blue)" stroke-width="1.8" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>
   </svg>
   ${pts.map((p,i)=>`<button class="chart-point" aria-label="${pointNumber(i)} ${html(p.title)}, reduction ${num(gains[i],2)}%" aria-pressed="${sel===i}" data-key="point" data-value="${i}" style="left:${x(i)}%;top:${y(gains[i])}%"><span></span></button>
    <span class="x-tick ${sel===i?'chosen':''}" style="left:${x(i)}%">${pointNumber(i)}</span>`).join('')}
  </div>
  <div class="trend-selected" aria-live="polite"><span><b>${pointNumber(sel)}  ${html(chosen.title)}</b> · ${num(chosen.seconds)} s</span>
    <span>vs. baseline ${sinceStart(-gains[sel])}  ${Number.isFinite(chosen.psnr)?'PSNR '+num(chosen.psnr,2)+' dB':''}</span></div>
  <div class="footnote">Reduction = 1 − current median ÷ first median. ${series.live?'Same GPUs. Lossless output and official VGX eligibility remain unverified.':series.model==='h3'?'Some builds used separate branches. The last retest ran on another node.':'GPU sets varied between stages.'}${series.live?'':' Hardware affects latency. Gains do not add up.'}</div>
 </section>`;
}
const experimentNames={
 'h3-A100-8':['Sampler sync','TP2 / U4 · With and without the sync patch'],
 'h3-H200-8':['8-GPU attention','U8 · Skip the gather step specific to four GPUs'],
 'h3-B200-8':['Sampler sync','TP1 / U8 · Check for eight-GPU regressions'],
 'wan22-B300-4':['4-GPU runtime upgrade','CFG2 / U2 · Stable vs. development build'],
 'wan22-B300-8':['8-GPU runtime upgrade','CFG2 / U4 · Stable vs. development build'],
 'wan22-B200-8':['8-GPU runtime upgrade','CFG2 / U4 · Stable vs. development build'],
 'wan22-H100-8':['Explicit compilation','CFG2 / U4 · Check attention kernels']
};
function runningCard(r){
 const [name,note]=experimentNames[cellId(r)]||['Short end-to-end test','3 inputs per version'];
 const candidate=r.arms.find(a=>a.name!=='base'),base=r.arms.find(a=>a.name==='base');
 const d=baselineChange(r.arms);
 const k=rowId(r),open=k===state.opened;
 return `<article class="panel active-case ${open?'is-open':''}">
 <button class="case-toggle" data-open="${html(k)}" aria-expanded="${open}">
 <span class="between"><b>${model(r.model)} · ${card(r)}</b>${statusPill(r)}</span>
 <strong>${html(name)}</strong><span class="case-note">${html(note)}</span>
 <span class="between run-value"><b>${base?num(base.median)+' / ':''}${num(candidate?.median)} s</b>
 ${d!==null?`<span class="difference ${d<0?'gain':d>0?'loss':''}">${sign(d)}%</span>`:`<small>${base?'Pending':'Candidate only'}</small>`}</span>
 <span class="between case-meter"><span>${segments(r.done,r.total,true)} ${r.done}/${r.total}</span>
 <span>${Number.isFinite(candidate?.psnr)?'PSNR '+num(candidate.psnr,2)+' dB':'Unscored'}  ${open?'−':'+'}</span></span>
 ${costOf(r)?`<small class="card-time">Queue ${duration(costOf(r).wait_s)} · Run ${duration(costOf(r).run_s)}${costOf(r).shared?' · shared':''}</small>`:''}
 </button>${open?details(r):''}</article>`;
}
function caseView(){
 const rows=VgxReview.currentRows(data).filter(r=>r.model===state.study).sort(byCard);
 const {series,options}=seriesFor(rows);
 const pts=series.points;
 const sel=state.point==='last'?pts.length-1:Number(state.point);
 return title('Optimization cases','Median end-to-end latency <i>·</i> BF16 <i>·</i> Concurrency 1',tabs('study',models.slice(1),state.study))+
 options.replace('class="switch"','class="switch series-options"')+cumulative(series)+`<div class="cases-header"><h2>Current tests</h2><span>Local diagnostics · 3 inputs per version · Select a scored pair to chart it</span></div>
 <div class="case-cards current-cards">${rows.map(runningCard).join('')}</div>
 <div class="cases-header"><h2>Run history</h2><span>${card(series)} · ${series.live?'Standalone 3':series.scope===20?'All 20':'First 3 of 20'} · Select a card to locate it on the chart</span></div>
 <div class="case-cards historical">${pts.map((p,i)=>{
  const change=100*(p.seconds/pts[0].seconds-1);
  const quality=dual(p.psnr,pts[0].psnr)?p.psnr-pts[0].psnr:null;
  return `<button class="panel historic" aria-pressed="${i===sel}" data-key="point" data-value="${i}">
   <span class="between"><span class="stage-id">${pointNumber(i)} · ${p.stage}${p.repeat?' · Retest':''}</span><small>${p.at?p.at.slice(5):'Current'}</small></span>
   <strong>${html(p.title)}</strong><span class="case-note">${html(p.note)}</span>
   <span class="between run-value"><b>${num(p.seconds)} s</b>${i?`<span class="difference ${change<0?'gain':change>0?'loss':''}">${sinceStart(change)}</span>`:'<small>Baseline</small>'}</span>
   <span class="case-psnr">${quality===null?'No reference score':`PSNR ${num(p.psnr,2)} dB${i?' · vs. baseline '+sign(quality,2)+' dB':''}`}</span>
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
 $('live').textContent=failed?'Saved data':stale?'Delayed':pending?'Checking':'Up to date';
 $('time').textContent=hour(at/1000)+' PT';
 $('foot').textContent='Verified '+publicBoard.at.slice(0,16).replace('T',' ')+' UTC · Scheduled every 15 min';
 const warnings=[];
 if(failed||stale)warnings.push('Refresh delayed. Showing the last verified leaderboard.');
 if(offline||(!data.terminal&&Math.abs(Date.now()/1000-data.at)>420))warnings.push('Local test progress may be delayed.');
 $('warning').textContent=warnings.join('  ');
 $('warning').hidden=!warnings.length;
}
function matchedPoint(r){
 const pair=data.pairs.find(p=>p.model===r.model&&r.gpu==='H200'&&p.cards===r.cards);
 const ex=VgxReview.currentRows(data).find(e=>cellId(e)===cellId(r));
 if(pair?.verified)return {category:'complete',label:'Paired',description:'20 verified samples per engine on the same GPUs',pair};
 if(ex){
  if(groupState(ex)==='scored')return {category:'complete',label:'Scored',description:'Omni · '+ex.done+'/'+ex.total+' timed requests',ex};
  if(groupState(ex)==='error')return {category:'problem',label:'Review',description:'Run failed. Check the results.',ex};
  if(groupState(ex)==='waiting')return {category:'waiting',label:'Queued',description:'Waiting for GPUs',ex};
  return {category:'running',label:'Running',description:'Timing '+ex.done+'/'+ex.total+' requests',ex};
 }
 return {category:'unstarted',label:r.gpu==='MI355X'?'Needs ROCm':'Untested',description:r.gpu==='MI355X'?'Requires ROCm. No local run this round.':'No end-to-end test scheduled this round.'};
}
function pointSummary(rows){
 const statuses=rows.map(r=>matchedPoint(r).category);
 const labels=[['complete','Tested'],['running','Running'],['waiting','Queued'],['problem','Review'],['unstarted','Untested']];
 return `<div class="point-summary"><span>Local status · ${rows.length} configurations</span>${labels.map(([c,s])=>{
  const n=statuses.filter(v=>v===c).length;
  return n?`<span class="coverage ${c}">${s} <b>${n}</b></span>`:'';
 }).join('')}<span class="meta">Updated ${hour(data.at)} PT</span></div>`;
}
function localLink(r){
 const item=matchedPoint(r);
 const button=item.pair?`<button class="plain" data-whole="${r.model}">Compare engines</button>`:
  item.ex&&hasFollowup(item.ex)?`<a class="plain" href="#review/${cellId(item.ex)}">Review local test →</a>`:
  item.ex?`<button class="plain" data-jump="${html(rowId(item.ex))}">View local test</button>`:'';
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
  if(!r)return '<div><h3>'+n+'</h3><p>No comparable data</p></div>';
  return `<div><h3>${n}</h3><b>${num(r[k],2)}</b><small>${unit}</small><p>${html(r.date)}<br>TP${html(r.tp)} / U${html(r.u)}<br><code>${html(r.version)}</code><br>${r.qualified?'Release qualified':'Release pending'}</p>
  <a href="https://github.com/SemiAnalysisAI/InferenceX/actions/runs/${encodeURIComponent(r.run)}" target="_blank" rel="noreferrer">View run</a></div>`;
 };
 const cell=r=>{
  if(!r)return '<div class="cell unlisted">Unlisted</div>';
  const g=gap(r),color=better(g)?'var(--green)':'var(--coral)';
  const active=chosen===r, point=matchedPoint(r);
  return `<button aria-pressed="${active}" class="cell ${active?'active':''}" data-key="cell" data-value="${cellId(r)}" aria-label="${model(r.model)} ${card(r)} ${point.label} ${g===null?'Incomplete pair':sign(g)+'%'}"
  style="${g!==null?'color:'+color+';background:color-mix(in srgb,'+color+' '+Math.min(22,5+Math.abs(g)*.62)+'%,var(--white))':''}">
  <b>${g===null?r.omni&&r.sgl?'Unverified':'One side':sign(g)+'%'}</b><small>${num(r.omni?.[k],2)} / ${num(r.sgl?.[k],2)}</small><span class="coverage ${point.category}">${point.label}</span></button>`;
 };
 const matrix=[];
 for(const m of ['h3','wan22']){
  const subset=rows.filter(r=>r.model===m);
  const comparable=subset.filter(r=>gap(r)!==null);
  matrix.push(`<div class="matrix-group">${logo({model:m})}<small>Omni leads ${comparable.filter(r=>better(gap(r))).length} / ${comparable.length}</small></div>`);
  for(const gpu of hardware){
   matrix.push(`<div class="model-head">${html(gpu)}</div>`+
    [1,2,4,8].map(n=>cell(subset.find(r=>r.gpu===gpu&&r.cards===n))).join(''));
  }
 }
 return title('VGX leaderboard','Verified '+html(publicBoard.at.slice(0,16).replace('T',' '))+' UTC <i>·</i> BF16 <i>·</i> Concurrency 1',
 tabs('metric',Object.entries(metrics).map(([key,v])=>[key,v[0]]),k))+pointSummary(rows)+
 `<div class="cols"><div class="panel"><div class="heading"><h2>${label} · ${unit}</h2><div class="legend"><b class="good">Omni leads ${present.filter(r=>better(gap(r))).length} / ${present.length}</b><span>${up?'Higher':'Lower'} is better</span></div></div>
 <div class="matrix"><span></span>${[1,2,4,8].map(n=>'<div class="colhead">'+n+' × GPU</div>').join('')}${matrix.join('')}</div>
 <div class="footnote">Gap = Omni ÷ SGLang − 1. Values show Omni / SGLang. Untested means no local result this round. Unlisted means no matching public result.</div></div>
 <aside class="panel focus"><div class="heading"><h2>${model(chosen.model)} · ${card(chosen)}</h2>
 ${gap(chosen)===null?tag('grey','No pair'):`<span class="tag ${better(gap(chosen))?'green':'red'}">${sign(gap(chosen))}%</span>`}</div>
 <div class="padded"><p>${label} · ${unit}</p><div class="vers">${version(chosen.omni,'Omni')}${version(chosen.sgl,'SGLang')}</div>
   ${chosen.layout||!chosen.sgl||!chosen.omni?'':'<div class="note">Parallel settings differ between engines.</div>'}
 ${localLink(chosen)}<p>Each engine uses its latest 20-sample public run. Hardware and versions may differ. Local status labels do not affect rankings.</p>
 <p class="space"><a href="https://inferencex.semianalysis.com/vgx" target="_blank" rel="noreferrer">InferenceX VGX</a></p></div></aside></div>`;
}

function draw(){
 if(state.view==='public')pullBoard();
 const focused=document.activeElement;
 const oldKey=focused?.dataset?.key||null,oldVal=focused?.dataset?.value,oldRun=focused?.dataset?.open;
 document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===state.view);b.setAttribute('aria-current',b.dataset.view===state.view?'page':'false')});
 $('screen').innerHTML=state.view==='live'?liveView():state.view==='cases'?caseView():
   state.view==='review'?VgxReview.render(data,state,{html,num,sign,card,model,title,tag,tabs,groupState,experimentNames,byCard,allocation}):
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
 if (offline) notes.push('Live results unavailable. Showing the latest snapshot.');
 else if(stale) notes.push('Updates delayed. Check the snapshot time.');
 if(data.warning)notes.push('Some metrics are unavailable.');
 if([...(data.gelu?[data.gelu]:[]),...data.experiments,...(data.followups||[])].some(r=>r.state==='error'))notes.push('Some runs need review.');
 const label=data.terminal?'Finished':offline?'Offline':stale?'Delayed':!synced?'Connecting':data.warning?'Partial':'Live';
 $('live').textContent=label;
 $('live').className=notes.length?'warn':'ok';
 $('time').textContent=hour(data.at)+' PT';
 $('time').dateTime=new Date(data.at*1000).toISOString();
 $('warning').textContent=notes.join(' ');
 $('warning').hidden=!notes.length;
 const date=new Date(data.at*1000).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
 $('foot').textContent='Updated '+date+' '+hour(data.at)+' PT · '+(data.terminal?'Final snapshot':'Checks every 30 seconds');
}
function valid(d){
 return Number.isSafeInteger(d?.at)&&typeof d.terminal==='boolean'&&typeof d.warning==='boolean'&&
  VgxReview.validFollowups(d)&&VgxReview.validGelu(d)&&Array.isArray(d.experiments)&&d.experiments.length===7&&d.experiments.every((r,i)=>{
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
 state.view=viewFromURL();state.trial=trialFromURL();state.reviewFilter='all';
 if(state.view==='pairs'){state.which=state.filter==='wan22'?'wan22':'h3';state.scope='full'}
 draw();
 if(state.trial)document.querySelector('.trial-detail')?.scrollIntoView({block:innerWidth<=820?'start':'nearest'});
 else window.scrollTo(0,0);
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
