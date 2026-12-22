/* P4 is a diagnostic screen. An instrumented forward is never a retest. */
const VgxReview=(()=>{
'use strict';
const id=r=>[r.model,r.gpu,r.cards].join('-');
// The metric feed keeps its original wire labels. Never render raw scheduler text.
const phases={
 '等待中':'Queued','等待调度':'Queued','等待优先级':'Queued','等待空闲 GPU':'Waiting for GPUs',
 '等待前序作业':'Waiting on prior run','节点暂不可用':'Waiting for GPUs',
 '等待匹配节点':'Waiting for GPUs','作业已暂停':'Paused','达到 GPU 配额':'GPU limit reached',
 '达到作业数上限':'Job limit reached','等待同作业的 Wan':'Waiting for Wan',
 '同步中':'Syncing','准备中':'Preparing','拷贝权重':'Copying weights','权重就绪':'Weights ready',
 '等待评分':'Awaiting scores','已评分，等待时间线':'Analyzing profile','分析中':'Analyzing profile',
 '采集时间线':'Profiling','采样中':'Profiling','已完成':'Complete',
 '启动服务':'Starting service','启动中':'Starting service','预热中':'Warming up','测量中':'Measuring',
 '计划不匹配':'Plan mismatch','样本异常':'Invalid sample','请求失败':'Request failed','异常':'Error'
};
function phase(r){
 const key=String(r.phase||'').replace(/^(base|sync|nightly) /,'');
 if(Object.hasOwn(phases,key))return phases[key];
 return ({running:'Running',pending:'Queued',done:'Complete',error:'Error'})[r.state]||'Checking status';
}
const reasons={
 stage_stop:'Stopped after slow weight transfer',
 stage_timeout:'Weight transfer timed out before timing began',
 kernel_cache:'Warmup failed because the offline attention kernel was missing',
 rescheduled:'Requeued with updated resources'
};
const plan={
 'h3-A100-8':['85cfe66c → sampler sync patch','Keep FA2. All three split attention variants were slower at both sequence lengths on one GPU.'],
 'h3-H200-8':['U8 · 7-head FA3','Run the native baseline on the same eight GPUs. Four-GPU results cannot establish a speedup here.'],
 'h3-B200-8':['85cfe66c → sampler sync patch','Use the same verified offline kernel for both versions. Check that warmup succeeds.'],
 'wan22-B300-4':['0.32.0 → 6793dedc','Test the self-attention backend alone. Hold cross-attention and other settings fixed.'],
 'wan22-B300-8':['0.32.0 → 6793dedc','Track weight transfer and verification separately. Release the GPUs if staging exceeds 10 minutes.'],
 'wan22-B200-8':['0.32.0 → 6793dedc','Measure attention and inter-GPU waits separately, then test one change at a time.'],
 'wan22-H100-8':['Explicit compilation · 10-head FA3','Test the default backend on the same eight GPUs. Check the compilation path and outputs.']
};
const finite=Number.isFinite;
function valid(r){
 const bounded=(v,lo,hi)=>finite(v)&&v>=lo&&v<=hi;
 const optional=(v,limit)=>v===null||bounded(v,-limit,limit);
 const known=k=>Object.hasOwn(reasons,k);
 const observations=r.paired??[], windows=r.windows??[], prior=r.attempts??[];
 return typeof r.verified==='boolean'&&['pending','running','done','unknown','error'].includes(r.state)&&
   (r.isolated===undefined||typeof r.isolated==='boolean')&&
   (r.blocker==null||known(r.blocker))&&Array.isArray(prior)&&prior.length<=12&&prior.every(known)&&
   Array.isArray(observations)&&(!observations.length||r.verified&&r.arms.length===2&&observations.length===3&&
    observations.every((p,i)=>p&&typeof p.same==='boolean'&&bounded(p.saved,-3600,3600)&&
     Math.abs(r.arms[0].samples[i]-r.arms[1].samples[i]-p.saved)<.0011&&optional(p.psnr,150)&&optional(p.audio,2)))&&
   Array.isArray(windows)&&(!windows.length||windows.length===2&&windows.every(w=>w&&
    Number.isInteger(w.step)&&bounded(w.step,0,1000)&&bounded(w.ms,.01,3600000)&&
    [w.attention,w.gemm,w.comm].every(v=>bounded(v,0,100))))&&
   r.done===r.arms.reduce((n,a)=>n+a.done,0)&&r.arms.every(a=>
    a.done===a.samples.length&&a.done<=3&&a.samples.every(v=>bounded(v,.001,3600))&&
    typeof a.warm==='boolean'&&optional(a.psnr,150)&&(!r.verified||complete(a))&&
    (a.median===null||complete(a)&&a.samples.slice().sort((x,y)=>x-y)[1]===a.median));
}
const complete=a=>a.warm===true&&a.done===3&&a.samples?.length===3&&finite(a.median)&&a.median>0;
function evaluate(r,stage){
 const paired=r.arms.length===2, prior=r.attempts||[];
 const measured=r.done===r.total&&r.arms.every(complete);
 const scored=measured&&r.verified===true;
 const clean=scored&&stage!=='error';
 const delta=clean&&paired?100*(r.arms[1].median/r.arms[0].median-1):null;
 const pairs=scored&&paired&&r.paired?.length===3?r.paired:[];
 const worst=pairs.reduce((k,p,i)=>finite(p.psnr)&&(k<0||p.psnr<pairs[k].psnr)?i:k,-1);
 const wins=pairs.filter(p=>p.saved>0).length;
 const note=plan[id(r)]?.[1]||'Check the original run records.';
 let label,action,tone,group;
 if(stage==='error'){
  label=r.blocker?'Setup blocked':'Investigate';tone='red';group='blocked';
  action= r.blocker==='kernel_cache'||r.blocker==='stage_timeout'?note:'Check the run and scoring records. The trend excludes failed runs.';
 }else if(!clean){
  label=stage==='waiting'?(prior.length?'Retry queued':'Queued'):measured?'Awaiting scores':prior.length?'Retrying':'Measuring';tone='grey';group='open';
  action=measured?'Review the outputs after the score files pass validation.':
    prior.length&&prior.at(-1)!=='rescheduled'&&!r.done?note:'Keep the completed samples while timing and scoring finish.';
 }else if(!paired){
  label='No baseline';tone='blue';group='single';action=note;
 }else{
  group='paired';
  label=delta>=0?'No speedup':!pairs.length?'Check files':wins===3?'Retest needed':'Mixed results';
  tone=delta>=0?'amber':'green';
  const focus=worst>=0&&pairs[worst].psnr<0?`Check the ${r.model==='h3'?'video and audio':'video'} for sample ${worst+1} first.`:'Review each output for quality.';
  action=focus+(delta>=0?' Investigate slow samples before adopting this change.':' Restart the service and rerun the same three inputs, candidate first and baseline second.');
 }
 return {measured,scored,clean,paired,delta,pairs,worst,wins,group,label,tone,action};
}
// Preserve the original seven rows. Only the latest run for a GPU configuration
// feeds decisions, and its costs come from the same section of the snapshot.
function currentRows(data){
 return data.experiments.map(r=>data.followups?.find(f=>id(f)===id(r))||r);
}
function costOf(data,r){
 if(r===data.gelu)return data.usage?.gelu;
 const section=data.followups?.includes(r)?'followups':'rows';
 return data.usage?.[section]?.find(c=>id(c)===id(r));
}
function validComparison(r,candidate){
 return r.total===6&&Number.isInteger(r.done)&&
   typeof r.phase==='string'&&Object.hasOwn(phases,r.phase)&&Array.isArray(r.arms)&&r.arms.length===2&&
   r.arms.every((a,i)=>a?.name===(i?candidate:'base')&&Array.isArray(a.samples)&&
    (a.psnr===null||r.verified&&a.psnr>=0))&&valid(r);
}
function validCost(c){
 return c.shared===false&&c.gpu_s===c.run_s*c.cards&&
   [c.gpu_s,c.run_s,c.wait_s].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000);
}
function validGelu(data){
 const r=data.gelu,c=data.usage?.gelu;
 const matches=x=>x.model==='wan22'&&x.gpu==='H200'&&x.cards===8;
 if(r==null)return c==null;
 return matches(r)&&validComparison(r,'nightly')&&(c==null||matches(c)&&validCost(c));
}
function validFollowups(data){
 const runs=data.followups===undefined?[]:data.followups;
 const costs=data.usage?.followups;
 const expected={'h3-H200-8':'sync','wan22-H100-8':'nightly'};
 const configs=rows=>Array.isArray(rows)&&rows.length===2&&rows.every(r=>
    r&&typeof r.model==='string'&&typeof r.gpu==='string'&&r.cards===8&&Object.hasOwn(expected,id(r)))&&id(rows[0])!==id(rows[1]);
 if(!Array.isArray(runs))return false;
 if(!runs.length)return costs===undefined||Array.isArray(costs)&&!costs.length;
 if(!configs(runs)||!runs.every(r=>validComparison(r,expected[id(r)])))return false;
 if(costs===undefined)return data.usage?.rows===undefined;
 return configs(costs)&&costs.every(validCost);
}
function timedArm(a,label,num){
 return `<span>${label} <b>${a.done}/3</b>${finite(a.median)?` · ${num(a.median)} s`:''}</span>`;
}
function followupPanel(rows,helpers){
 if(!rows.length)return '';
 const {num,sign,card,model,groupState,statusPill,allocation,segments}=helpers;
 const sum=key=>rows.reduce((n,r)=>n+r[key],0);
 const done=sum('done'),total=sum('total');
 return `<section class="panel followup-panel">
 <div class="section-heading"><h2>Same-GPU follow-ups</h2>
 <div class="followup-progress">${segments(done,total)} <b class="number">${done}/${total}</b> timed requests</div></div>
 <div class="followup-grid">${rows.map(r=>{
   const {delta}=evaluate(r,groupState(r));
   return `<article>
    <div class="between"><h3>${model(r.model)} · ${card(r)}</h3>${statusPill(r)}</div>
    <div class="followup-arms">${timedArm(r.arms[0],'Baseline',num)} → ${timedArm(r.arms[1],'Candidate',num)}</div>
    ${allocation(r)}
    <a class="review-link" href="#review/${id(r)}"><span>${delta===null?`${r.done}/${r.total} timed`:`Latency ${sign(delta)}%`}</span>Review →</a>
   </article>`;
 }).join('')}</div>
 <div class="footnote">Local diagnostics · 3 inputs per version. Lossless output and official VGX eligibility remain unverified.</div>
 </section>`;
}
// P5 shares a GPU configuration with a historical comparison, but has its own
// fixed build, timing receipts and reference scores.
function geluPanel(r,helpers){
 if(!r)return '';
 const {num,sign,card,model,groupState,statusPill,allocation,segments}=helpers;
 const {delta,pairs}=evaluate(r,groupState(r));
 const result=delta===null?'':`<div class="followup-arms">
  <b>Same-GPU median latency ${sign(delta)}%</b> (fused vs native)
  ${pairs.length?`<span>Hash matches <b>${pairs.filter(p=>p.same).length}/3</b></span>
  <span>Reference ΔPSNR per input <b>${pairs.map(p=>sign(p.psnr,4)).join(' / ')}</b> dB</span>`:'<span>Per-input scores unavailable</span>'}
 </div>`;
 return `<section class="panel followup-panel" aria-label="P5 GELU comparison">
 <div class="followup-grid"><article>
  <div class="between"><h2>P5 · ${model(r.model)} · ${card(r)} · Native vs fused GELU</h2>
   <div class="followup-progress">${segments(r.done,r.total)} <b class="number">${r.done}/${r.total}</b>${statusPill(r)}</div></div>
  <div class="between"><div class="followup-arms">${timedArm(r.arms[0],'Native GELU',num)} → ${timedArm(r.arms[1],'Fused GELU',num)}</div>${allocation(r)}</div>
  ${result}
  <small>Local diagnostic · 3 inputs per version · Both use 6793dedc. Fusing bias and GELU changes BF16 rounding. Quality remains unverified.${delta!==null&&pairs.length?' Different hashes alone do not prove quality loss.':''}</small>
 </article></div></section>`;
}
function render(data,state,helpers){
 const {html,num,sign,card,model,title,tag,tabs,groupState,experimentNames,byCard}=helpers;
 const rows=currentRows(data).filter(r=>state.reviewFilter==='all'||state.reviewFilter===r.model)
    .sort((a,b)=>a.model.localeCompare(b.model)||byCard(a,b))
    .map(r=>({r,...evaluate(r,groupState(r))}));
 const x=rows.find(x=>id(x.r)===state.trial)||rows.find(x=>x.group==='paired')||rows[0];
 const {r}=x, k=id(r), [name,note]=experimentNames[k], candidate=r.arms.at(-1);
 const header=title('Experiment review','Local diagnostics <i>·</i> 3 inputs per version <i>·</i> BF16, concurrency 1',
     tabs('reviewFilter',[['all','All'],['h3','H3'],['wan22','Wan2.2']],state.reviewFilter));
 const tally=[['paired','Both versions scored'],['single','No baseline'],['open','In progress'],['blocked','Investigate']];
 const summary=tally.map(([g,text])=>`<span class="count-${g}"><b>${rows.filter(x=>x.group===g).length}</b>${text}</span>`).join('');
 const change=y=>y.delta===null?'':`<b class="number ${y.delta<0?'good':y.delta>0?'bad':''}">${sign(y.delta)}%</b>`;
 const queue=rows.map(y=>{
  const t=y.r;
  return `<button data-key="trial" data-value="${id(t)}" aria-pressed="${t===r}">
   <span class="between"><b>${model(t.model)} · ${card(t)}</b>${tag(y.tone,y.label)}</span>
   <span class="between">${html(experimentNames[id(t)][0])}${change(y)||`<span class="number">${y.clean?num(t.arms.at(-1).median)+' s':t.done+' / '+t.total}</span>`}</span></button>`;
 }).join('');
 const pairedRun=data.followups?.includes(r);
 const prior=r.attempts||[];
 const timeline=prior.map(code=>reasons[code]||'Earlier attempt');
 const current=r.blocker?reasons[r.blocker]:x.clean?'Short run complete':x.group==='blocked'?'Investigate':phase(r);
 if(timeline.length&&timeline.at(-1)===timeline.at(-2)){
    const last=timeline.pop();timeline[timeline.length-1]=last+' ×2';
 }
 const history=timeline.length||r.blocker?`<div class="prior"><b>Attempts</b> ${[...timeline,current].map(s=>html(s)).join(' <i>→</i> ')}</div>`:'';
 const action=`<div class="next-action"><b>Next</b><span>${html(x.action)}</span></div>`;
 const steps=[
    ['Timing',x.measured?'Complete':r.done+' / '+r.total,x.measured],
    ['Same GPUs',!x.paired?'No baseline':x.clean?'Paired':'Pending',x.clean&&x.paired],
    ['Quality',x.scored?'Review scores':'Pending',false],
    ['Reverse order','No retest yet',false]
 ].map(([key,text,ok])=>`<div class="${ok?'passed':''}"><b>${key}</b><span>${text}</span></div>`).join('');
 const unitChange=x.delta===null?'':`<span class="trial-delta">Latency ${change(x)}</span>`;
 const latency=`<div class="trial-times">${r.arms.map(a=>`<span>${a.name==='base'?'Baseline':'Candidate'} <b class="number">${num(a.median)} s</b></span>`).join('')}${unitChange}</div>`;
 const sample=(a,i)=>{const v=a?.samples?.[i];return num(typeof v==='number'?v:v?.s)};
 const titleText=x.pairs.length?`Faster ${x.wins}/3 · Hash matches ${x.pairs.filter(p=>p.same).length}/3`:
     x.scored?`Candidate PSNR ${num(candidate.psnr,2)} dB`:'Client latency in seconds';
 const audio=r.model==='h3'&&x.paired;
 const table=`<div class="receipt"><div class="between"><h3>Per sample</h3><small>${titleText}</small></div>
 <table><thead><tr><th>#</th>${x.paired?'<th><abbr title="Baseline">Base</abbr> (s)</th>':''}<th><abbr title="Candidate">Cand.</abbr> (s)</th>${x.paired?'<th>Saved (s)</th><th>ΔPSNR</th>':''}${audio?'<th>ΔAudio</th>':''}</tr></thead>
 <tbody>${[0,1,2].map(i=>{
    const p=x.pairs[i];
    return `<tr><th>${i+1}</th>${x.paired?`<td>${sample(r.arms[0],i)}</td>`:''}<td>${sample(candidate,i)}</td>${x.paired?`<td class="${p?.saved>0?'good':p?.saved<0?'bad':''}">${sign(p?.saved,3)}</td>
    <td class="${x.worst===i&&p?.psnr<0?'worst':''}">${sign(p?.psnr,4)}</td>`:''}${audio?`<td>${sign(p?.audio,4)}</td>`:''}</tr>`;
 }).join('')}</tbody></table><p>${x.paired?'Seconds saved = baseline − candidate. Δ = candidate − baseline for reference PSNR (dB)'+(audio?' and audio spectral cosine similarity':'')+'. Different file hashes alone do not establish a quality change.':'Candidate only. A baseline is needed to measure speedup.'}</p></div>`;
 const win=r.windows||[];
 const profile=win.length===2?`<div class="receipt"><div class="between"><h3>GPU time</h3><small>DiT steps ${win.map(w=>num(w.step,0)).join(' / ')}</small></div>
 ${[['attention','Attention'],['gemm','Matmul'],['comm','Comm.']].map(([key,label])=>
   `<div class="profile-part"><b>${label}</b><span>${win.map(w=>`<i style="width:${num(Math.max(0,Math.min(100,w[key])),1)}%"></i>`).join('')}</span>
    <code>${win.map(w=>num(w[key],1)+'%').join(' / ')}</code></div>`).join('')}
 <p>Each pair of bars uses the longest GPU activity span per step (${win.map(w=>num(w.ms,1)).join(' / ')} ms). Communication excludes overlap with compute. Profiling runs separately from timing and retests.</p></div>`:'';
 const memo=x.clean&&x.paired&&['h3-A100-8','wan22-B200-8','wan22-B300-4'].includes(k)?`<p class="clue"><b>Follow-up</b>${html(plan[k][1])}</p>`:'';
 const risk=k==='wan22-H100-8'?'Fused GELU changes intermediate rounding. Compare against unfused GELU on identical inputs.':
   k==='h3-H200-8'?'Check the attention and VAE kernels separately. This test keeps the experimental AdaLN plan off.':
   r.model==='h3'?'The sampler keeps all denoising steps. Check repeated baseline runs before attributing output changes to the patch.':
   'This compares two runtime versions. Recheck module precision and repeat both versions before attributing any output change.';
 const quality=`<p class="clue"><b><a href="https://github.com/SemiAnalysisAI/InferenceX/blob/f6064d3edbd3aedcd495c00547a70742cf53f4fa/video-generation/STANDARD.md#precision" target="_blank" rel="noopener noreferrer">VGX precision</a></b>${risk} A hash mismatch alone cannot establish a quality loss.</p>`;
 const isolated=r.isolated?'<p class="isolated">Timing, scoring and profiling finished for this model. The other model on the same GPUs failed and is tracked separately.</p>':'';
 return header+`<div class="trial-counts">${summary}</div><div class="trial-grid">
 <section class="trial-list panel" aria-label="Choose an experiment">${queue}</section>
 <article class="trial-detail panel" aria-label="Experiment details">
 <div class="between"><h2>${model(r.model)} · ${card(r)} · ${html(name)}</h2>${tag(x.tone,x.label)}</div>
 <p class="trial-note">${pairedRun?'Same GPUs · Baseline → candidate · ':''}${html(plan[k][0])} · ${html(note)}</p>
 ${latency}${helpers.allocation?.(r)||''}<div class="trial-steps">${steps}</div>${action}${history}${isolated}${table}${quality}${profile}${memo}
 <div class="trial-foot"><span>Three inputs cannot confirm a repeatable speedup, lossless output or official VGX eligibility.</span>${x.clean&&x.paired?`<button data-trend="${k}">View cumulative trend →</button>`:''}</div>
 </article></div>`;
}
return {evaluate,render,valid,phase,currentRows,costOf,validFollowups,followupPanel,validGelu,geluPanel};
})();
if(typeof module==='object'&&module.exports)module.exports=VgxReview;
