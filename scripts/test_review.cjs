const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluate,valid,phase}=require('../review.js');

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
