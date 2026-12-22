const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluate,valid,phase,currentRows,costOf,validFollowups,followupPanel,validGelu,geluPanel,render}=require('../review.js');

function fixture(){
 const arm=(name,s)=>({name,done:3,warm:true,median:s,samples:[s,s+1,s-1],psnr:18});
 return {model:'wan22',gpu:'B200',cards:8,verified:true,state:'done',done:6,total:6,
   arms:[arm('base',10),arm('nightly',9)],attempts:[],isolated:true,
   paired:[.2,-.25,.4].map(psnr=>({psnr,audio:null,saved:1,same:false}))};
}
test('a faster median cannot hide an individual quality decrease',()=>{
 const r=fixture();
 assert.ok(valid(r));
 const x=evaluate(r,'scored');
 assert.equal(x.wins,3);
 assert.equal(x.worst,1);
 assert.match(x.action,/sample 2/);
 assert.match(x.action,/Restart the service/);
 assert.ok(Math.abs(x.delta+10)<1e-8);
});
test('an independent profile does not count as a retest',()=>{
 const r=fixture();
 r.windows=[49,50].map(step=>({step,ms:900,attention:60,gemm:20,comm:5}));
 assert.ok(valid(r));
 assert.equal(evaluate(r,'scored').label,'Retest needed');
});
test('failure wins over verified status, no comparative gain',()=>{
 const x=evaluate(fixture(),'error');
 assert.equal(x.group,'blocked');
 assert.equal(x.delta,null);
});
test('single-arm absolute time does not create a comparison',()=>{
 const r=fixture();
 r.gpu='H100';r.arms.shift();r.paired=[];r.done=r.total=3;
 assert.ok(valid(r));
 const x=evaluate(r,'scored');
 assert.equal(x.group,'single');
 assert.equal(x.delta,null);
});
test('do not inherit an earlier failure or unverified times',()=>{
 const r=fixture();
 r.verified=false;r.state='pending';r.attempts=['stage_timeout','stage_timeout'];r.paired=[];
 assert.equal(evaluate(r,'waiting').label,'Retry queued');
 assert.equal(evaluate(r,'active').delta,null);
});
test('malformed frames, samples and history cannot replace a valid snapshot',()=>{
 for(const change of [{windows:[{}]},{attempts:['unknown']},{done:5},{paired:[null,null,null]}]){
  assert.equal(valid({...fixture(),...change}),false);
 }
 const r=fixture();r.arms[0].median+=.1;
 assert.equal(valid(r),false);
 const b=fixture();b.paired[0].saved*=2;
 assert.equal(valid(b),false);
});

test('review phases use English labels and never echo unknown raw status strings',()=>{
 assert.equal(phase({phase:'等待中'}),'Queued');
 assert.equal(phase({phase:'base 预热中'}),'Warming up');
 assert.equal(phase({phase:'已评分，等待时间线'}),'Analyzing profile');
 assert.equal(phase({phase:'unknown text',state:'pending'}),'Queued');
 assert.equal(phase({phase:'unknown text'}),'Checking status');
});

function withFollowups(){
 const wan={...fixture(),gpu:'H100',phase:'已完成',isolated:false};
 const h3={...wan,model:'h3',gpu:'H200',arms:[wan.arms[0],{...wan.arms[1],name:'sync'}]};
 const followups=[h3,wan];
 const experiments=[fixture(),...followups.map(r=>({...r,total:3,done:3,arms:[r.arms[1]],paired:[]}))];
 const costs=(rows,t)=>rows.map(({model,gpu,cards})=>({model,gpu,cards,shared:false,wait_s:3,run_s:t,gpu_s:t*cards}));
 return {experiments,followups,usage:{rows:costs(experiments,80),followups:costs(followups,114).reverse()}};
}

test('the latest pairs displace single runs for decisions only, with distinct costs',()=>{
 const data=withFollowups();
 const original=data.experiments[1];
 assert.ok(validFollowups(data));
 assert.deepEqual(currentRows(data),[data.experiments[0],...data.followups]);
 assert.equal(original.total,3);
 assert.equal(costOf(data,original).run_s,80);
 assert.equal(costOf(data,currentRows(data)[1]).run_s,114);
 delete data.usage;
 assert.ok(validFollowups(data));
 assert.equal(costOf(data,currentRows(data)[1]),undefined);
 delete data.followups;
 assert.ok(validFollowups(data));
 assert.deepEqual(currentRows(data),data.experiments);
 assert.ok(validFollowups({...data,followups:[]}));
});

test('reject missing, duplicate or invalid follow-up configurations and receipts',()=>{
 for(const corrupt of [
   d=>d.followups=null,
   d=>d.followups.pop(),
   d=>d.followups[0]=d.followups[1],
   d=>d.followups[0].arms.reverse(),
   d=>d.followups[0].arms[1].name='nightly',
   d=>d.followups[1].total=3,
   d=>d.followups[0].arms[0].samples=[1,2],
   d=>d.followups[0].arms[0].median=11,
   d=>d.followups[0].phase='raw status',
   d=>d.followups[1].cards='8',
   d=>d.followups[1].gpu='B300',
   d=>d.usage.followups[0].gpu_s++,
   d=>d.usage.followups[1].wait_s=-1,
   d=>d.usage.followups[1]=d.usage.followups[0],
   d=>delete d.usage.followups,
   d=>delete d.followups
 ]){
  const d=withFollowups();corrupt(d);
  assert.equal(validFollowups(d),false,String(corrupt));
 }
});

test('separate progress, review links and trend controls follow the new comparison',()=>{
 const d=withFollowups();
 const helpers={num:String,sign:String,model:String,card:r=>r.gpu,html:String,title:String,
  groupState:r=>r.verified?'scored':'waiting',segments:()=>'',statusPill:phase,
  allocation:r=>'Queue '+costOf(d,r).wait_s+' Run '+costOf(d,r).run_s,
  tag:(_,label)=>label,tabs:()=>'',byCard:()=>0,experimentNames:{'h3-H200-8':['Test','Pair']}};
 const state={trial:'h3-H200-8',reviewFilter:'h3'};
 const scored=render(d,state,helpers);
 assert.match(scored,/data-trend="h3-H200-8"/);
 assert.match(scored,/Hash matches 0\/3/);
 assert.match(scored,/Different file hashes alone do not establish a quality change/);
 for(const r of d.followups){
  Object.assign(r,{done:0,state:'pending',phase:'等待中',verified:false,paired:[],
    arms:r.arms.map(({name})=>({name,done:0,warm:false,samples:[],median:null,psnr:null}))});
 }
 assert.ok(validFollowups(d));
 const panel=followupPanel(d.followups,helpers);
 assert.match(panel,/0\/12/);
 assert.match(panel,/Queue 3 Run 114/);
 assert.match(panel,/href="#review\/h3-H200-8"/);
 assert.match(panel,/href="#review\/wan22-H100-8"/);
 assert.match(panel,/Local diagnostics · 3 inputs per version/);
 assert.equal(followupPanel([],helpers),'');
 const pending=render(d,state,helpers);
 assert.match(pending,/Queue 3 Run 114/);
 assert.match(pending,/0 \/ 6/);
 assert.doesNotMatch(pending,/data-trend=/);
});

function geluFixture(){
 const d=withFollowups();
 d.gelu={...fixture(),gpu:'H200',isolated:false,phase:'已完成'};
 d.usage.gelu={model:'wan22',gpu:'H200',cards:8,shared:false,wait_s:14,run_s:122,gpu_s:976};
 return d;
}

test('P5 is optional and cannot replace a current run or reuse its allocation',()=>{
 const d=geluFixture();
 const current=currentRows(d);
 assert.deepEqual(current,[d.experiments[0],...d.followups]);
 assert.ok(validGelu(d));
 assert.equal(costOf(d,d.gelu),d.usage.gelu);
 d.usage.rows.push({...d.usage.gelu,run_s:777,gpu_s:6216});
 delete d.usage.gelu;
 assert.ok(validGelu(d));
 assert.equal(costOf(d,d.gelu),undefined);
 d.gelu=null;
 assert.ok(validGelu(d));
 assert.equal(geluPanel(d.gelu), '');
 delete d.gelu;
 assert.ok(validGelu(d));
 assert.deepEqual(currentRows(d),current);
});

test('P5 requires the Wan H200 pair, ordered versions and a consistent receipt',()=>{
 for(const corrupt of [
   d=>d.gelu=null,
   d=>d.gelu={},
   d=>d.gelu.model='h3',
   d=>d.gelu.gpu='H100',
   d=>d.gelu.cards=4,
   d=>d.gelu.total=3,
   d=>d.gelu.arms.reverse(),
   d=>d.gelu.arms[1].name='sync',
   d=>d.gelu.paired[1].same=0,
   d=>d.gelu.paired[2].saved=11,
   d=>d.usage.gelu.gpu='B200',
   d=>d.usage.gelu.wait_s=-1,
   d=>d.usage.gelu.gpu_s++
 ]){
  const d=geluFixture();corrupt(d);
  assert.equal(validGelu(d),false,String(corrupt));
 }
});

test('P5 shows timing first and only reports a gap and per-input scores after scoring',()=>{
 const d=geluFixture();
 const helpers={num:String,sign:(n,p=2)=>n.toFixed(p),model:String,card:r=>r.gpu,segments:()=>'',
  groupState:r=>r.state==='error'?'error':r.verified?'scored':'active',statusPill:phase,
  allocation:r=>'Queue '+costOf(d,r).wait_s+' Run '+costOf(d,r).run_s};
 const r=d.gelu;
 const scored=geluPanel(r,helpers);
 assert.match(scored,/Native vs fused GELU/);
 assert.match(scored,/Local diagnostic · 3 inputs per version/);
 assert.match(scored,/6793dedc/);
 assert.match(scored,/BF16 rounding/);
 assert.match(scored,/Quality remains unverified/);
 assert.match(scored,/Queue 14 Run 122/);
 assert.match(scored,/Same-GPU median latency -10.00%/);
 assert.match(scored,/Hash matches <b>0\/3/);
 assert.match(scored,/0.2000 \/ -0.2500 \/ 0.4000/);
 assert.match(scored,/Different hashes alone do not prove quality loss/);
 assert.doesNotMatch(scored,/#review|#compare|SGLang/);
 for(const change of [{state:'error'},{state:'running',verified:false,paired:[]}]){
  Object.assign(r,change);
  assert.doesNotMatch(geluPanel(r,helpers),/median latency|Hash matches|ΔPSNR/);
 }
 Object.assign(r,{state:'pending',phase:'等待中',done:0,verified:false,paired:[],
  arms:r.arms.map(({name})=>({name,warm:false,done:0,median:null,psnr:null,samples:[]}))});
 assert.ok(validGelu(d));
 const queued=geluPanel(r,helpers);
 assert.match(queued,/0\/6/);
 assert.match(queued,/Queued/);
 assert.doesNotMatch(queued,/median latency|Hash matches|ΔPSNR/);
});
