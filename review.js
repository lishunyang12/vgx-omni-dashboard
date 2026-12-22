/* P4 is a diagnostic screen. An instrumented forward is never a retest. */
const VgxReview=(()=>{
'use strict';
const id=r=>[r.model,r.gpu,r.cards].join('-');
const reasons={
 stage_stop:'权重复制过慢，提前停止',
 stage_timeout:'复制权重超时，未开始计时',
 kernel_cache:'离线注意力内核缺失，预热失败',
 rescheduled:'调整资源配置，重新排队'
};
const plan={
 'h3-A100-8':['85cfe66c → 采样同步补丁','保留原生 FA2。单卡筛选中，3 种分段注意力实现在两种长度下均更慢。'],
 'h3-H200-8':['U8 · 7 头 FA3','在相同八卡配置补测可运行的原生基线，避免用四卡成绩计算收益。'],
 'h3-B200-8':['85cfe66c → 采样同步补丁','为两个版本预置同一份校验过的离线内核，先检查预热是否通过。'],
 'wan22-B300-4':['0.32.0 → 6793dedc','单独检验自注意力后端，保持交叉注意力和其他设置不变。'],
 'wan22-B300-8':['0.32.0 → 6793dedc','重试时分开记录复制与校验进度。复制限时 10 分钟，超时即释放资源。'],
 'wan22-B200-8':['0.32.0 → 6793dedc','将注意力计算与卡间等待分开计时，再选择单项改动。'],
 'wan22-H100-8':['显式编译 · 10 头 FA3','在同一组八卡复测可运行的默认后端，核对编译路径与输出。']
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
 const note=plan[id(r)]?.[1]||'核对原始回执。';
 let label,action,tone,group;
 if(stage==='error'){
  label=r.blocker?'环境阻塞':'待排查';tone='red';group='blocked';
  action= r.blocker==='kernel_cache'||r.blocker==='stage_timeout'?note:'先检查运行和评分回执。异常数据不会进入累计趋势。';
 }else if(!clean){
  label=stage==='waiting'?(prior.length?'重试排队':'等待资源'):measured?'等待评分':prior.length?'重试中':'测量中';tone='grey';group='open';
  action=measured?'等待评分文件校验完成后复核输出。':
    prior.length&&prior.at(-1)!=='rescheduled'&&!r.done?note:'等待本轮实测和评分，保留已完成的样本。';
 }else if(!paired){
  label='缺同卡基线';tone='blue';group='single';action=note;
 }else{
  group='paired';
  label=delta>=0?'未见提速':!pairs.length?'待逐条复核':wins===3?'待反序复测':'需复核波动';
  tone=delta>=0?'amber':'green';
  const focus=worst>=0&&pairs[worst].psnr<0?`优先检查样本 ${worst+1} 的${r.model==='h3'?'画面和音频':'画面'}。`:'逐条核对输出质量。';
  action=focus+(delta>=0?'先排查慢样本，暂缓采用这项改动。':'重启服务，换成候选先跑、基线后跑，各测同样 3 条。');
 }
 return {measured,scored,clean,paired,delta,pairs,worst,wins,group,label,tone,action};
}
function render(data,state,helpers){
 const {html,num,sign,card,model,title,tag,tabs,groupState,experimentNames,byCard}=helpers;
 const rows=data.experiments.filter(r=>state.reviewFilter==='all'||state.reviewFilter===r.model)
    .sort((a,b)=>a.model.localeCompare(b.model)||byCard(a,b))
    .map(r=>({r,...evaluate(r,groupState(r))}));
 const x=rows.find(x=>id(x.r)===state.trial)||rows.find(x=>x.group==='paired')||rows[0];
 const {r}=x, k=id(r), [name,note]=experimentNames[k], candidate=r.arms.at(-1);
 const header=title('实验复盘','P4 短测 <i>·</i> 每版预热 1 次，实测 3 条 <i>·</i> BF16，并发 1',
     tabs('reviewFilter',[['all','全部'],['h3','H3'],['wan22','Wan2.2']],state.reviewFilter));
 const tally=[['paired','双版本已评分'],['single','待补基线'],['open','排队或测量'],['blocked','待排查']];
 const summary=tally.map(([g,text])=>`<span class="count-${g}"><b>${rows.filter(x=>x.group===g).length}</b>${text}</span>`).join('');
 const change=y=>y.delta===null?'':`<b class="number ${y.delta<0?'good':y.delta>0?'bad':''}">${sign(y.delta)}%</b>`;
 const queue=rows.map(y=>{
  const t=y.r;
  return `<button data-key="trial" data-value="${id(t)}" aria-pressed="${t===r}">
   <span class="between"><b>${model(t.model)} · ${card(t)}</b>${tag(y.tone,y.label)}</span>
   <span class="between">${html(experimentNames[id(t)][0])}${change(y)||`<span class="number">${y.clean?num(t.arms.at(-1).median)+' s':t.done+' / '+t.total+' 条'}</span>`}</span></button>`;
 }).join('');
 const prior=r.attempts||[];
 const timeline=prior.map(code=>reasons[code]||'历史尝试');
 const current=r.blocker?reasons[r.blocker]:x.clean?'完成短测':x.group==='blocked'?'等待排查':r.phase;
 if(timeline.length&&timeline.at(-1)===timeline.at(-2)){
    const last=timeline.pop();timeline[timeline.length-1]=last+' ×2';
 }
 const history=timeline.length||r.blocker?`<div class="prior"><b>尝试记录</b> ${[...timeline,current].map(s=>html(s)).join(' <i>→</i> ')}</div>`:'';
 const action=`<div class="next-action"><b>下一步</b><span>${html(x.action)}</span></div>`;
 const steps=[
    ['计时',x.measured?'已测满':r.done+' / '+r.total+' 条',x.measured],
    ['同卡对照',!x.paired?'缺基线':x.clean?'已配对':'待核对',x.clean&&x.paired],
    ['质量',x.scored?'已评分 · 待复核':'待评分',false],
    ['独立复测','未记录',false]
 ].map(([key,text,ok])=>`<div class="${ok?'passed':''}"><b>${key}</b><span>${text}</span></div>`).join('');
 const unitChange=x.delta===null?'':`<span class="trial-delta">时延 ${change(x)}</span>`;
 const latency=`<div class="trial-times">${r.arms.map(a=>`<span>${a.name==='base'?'基线':'候选'} <b class="number">${num(a.median)} s</b></span>`).join('')}${unitChange}</div>`;
 const sample=(a,i)=>{const v=a?.samples?.[i];return num(typeof v==='number'?v:v?.s)};
 const titleText=x.pairs.length?`候选更快 ${x.wins}/3 · 文件一致 ${x.pairs.filter(p=>p.same).length}/3`:
     x.scored?`候选 PSNR ${num(candidate.psnr,2)} dB`:'客户端时延 · 秒';
 const audio=r.model==='h3'&&x.paired;
 const table=`<div class="receipt"><div class="between"><h3>逐条测量</h3><small>${titleText}</small></div>
 <table><thead><tr><th>样本</th>${x.paired?'<th>基线 s</th>':''}<th>候选 s</th>${x.paired?'<th>节省 s</th><th>ΔPSNR</th>':''}${audio?'<th>Δ音频</th>':''}</tr></thead>
 <tbody>${[0,1,2].map(i=>{
    const p=x.pairs[i];
    return `<tr><th>${i+1}</th>${x.paired?`<td>${sample(r.arms[0],i)}</td>`:''}<td>${sample(candidate,i)}</td>${x.paired?`<td class="${p?.saved>0?'good':p?.saved<0?'bad':''}">${sign(p?.saved,3)}</td>
    <td class="${x.worst===i&&p?.psnr<0?'worst':''}">${sign(p?.psnr,4)}</td>`:''}${audio?`<td>${sign(p?.audio,4)}</td>`:''}</tr>`;
 }).join('')}</tbody></table><p>${x.paired?'节省时间为基线减候选。参考 PSNR（dB）'+(audio?'与音频频谱余弦相似度':'')+'的变化为候选减基线。':'仅测候选版，无法计算相对收益。'}</p></div>`;
 const win=r.windows||[];
 const profile=win.length===2?`<div class="receipt"><div class="between"><h3>耗时分布</h3><small>DiT 前向 ${win.map(w=>num(w.step,0)).join(' / ')}</small></div>
 ${[['attention','注意力'],['gemm','矩阵乘'],['comm','未重叠通信']].map(([key,label])=>
   `<div class="profile-part"><b>${label}</b><span>${win.map(w=>`<i style="width:${num(Math.max(0,Math.min(100,w[key])),1)}%"></i>`).join('')}</span>
    <code>${win.map(w=>num(w[key],1)+'%').join(' / ')}</code></div>`).join('')}
 <p>各次占比按 GPU 活动跨度最长的进程计算，跨度分别为 ${win.map(w=>num(w.ms,1)).join(' / ')} ms。采样使用独立服务，不计入短测或复测。</p></div>`:'';
 const memo=x.clean&&x.paired&&['h3-A100-8','wan22-B200-8','wan22-B300-4'].includes(k)?`<p class="clue"><b>后续实验</b>${html(plan[k][1])}</p>`:'';
 const isolated=r.isolated?'<p class="isolated">本模型的计时、评分和采样全部完成。同次分配的另一个模型失败，已分开记录。</p>':'';
 return header+`<div class="trial-counts">${summary}</div><div class="trial-grid">
 <section class="trial-list panel" aria-label="选择实验">${queue}</section>
 <article class="trial-detail panel" aria-label="实验详情">
 <div class="between"><h2>${model(r.model)} · ${card(r)}　${html(name)}</h2>${tag(x.tone,x.label)}</div>
 <p class="trial-note">${html(plan[k][0])}　·　${html(note)}</p>
 ${latency}<div class="trial-steps">${steps}</div>${action}${history}${isolated}${table}${profile}${memo}
 <div class="trial-foot"><span>短测仅用于筛选，暂未确认稳定收益。</span>${x.clean&&x.paired?`<button data-trend="${k}">查看累计趋势 →</button>`:''}</div>
 </article></div>`;
}
return {evaluate,render,valid};
})();
if(typeof module==='object'&&module.exports)module.exports=VgxReview;
