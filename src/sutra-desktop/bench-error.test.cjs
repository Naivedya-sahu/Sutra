const test=require('node:test'),a=require('node:assert/strict');
const {compare}=require('./src-sutra/engineering.cjs');
const csv=xs=>'time (ms),V\n'+xs.map((v,i)=>`${2*i},${v}`).join('\n');
const close=(x,y)=>a.ok(Math.abs(x-y)<1e-12,`${x} != ${y}`);
test('equal means do not hide cancelling errors, ties retain first sample',()=>{
 const r=compare(csv([0,1,2]),csv([2,1,0]),'V',0,2);
 a.equal(r.delta,0);close(r.error.rms,Math.sqrt(8/3));close(r.error.mae,4/3);
 a.deepEqual(r.error.peak,{absolute:2,signed:2,time:0,index:1});a.equal(r.axis,'time (ms)');
});
test('sample-weighted, signed B minus A; endpoints inside, first violation locatable',()=>{
 const r=compare(csv([0,0,1]),csv([0,-3,1]),'V',0,1);
 a.equal(r.delta,-1);a.equal(r.a.firstOutside,null);a.deepEqual(r.b.firstOutside,{index:2,time:2,value:-3});
 a.equal(r.error.peak.signed,-3);a.equal(r.error.mae,1);close(r.error.rms,Math.sqrt(3));
});
test('reject invalid limits and nonfinite derived quantities',()=>{
 const c=csv([1]);for(const bounds of [[NaN,1],[0,NaN],['0',1],[2,1]])a.throws(()=>compare(c,c,'V',...bounds));
 a.throws(()=>compare(csv([-1e308]),csv([1e308]),'V'),/range/i);
 a.throws(()=>compare(csv([-1e308,1e308]),csv([-1e308,1e308]),'V'),/range/i);
});
test('one sample, no difference, very large finite samples',()=>{
 for(const xs of [[0],[1e200,1e200]]){const r=compare(csv(xs),csv(xs),'V');a.equal(r.error.rms,0);a.equal(r.error.peak.index,1);a.ok(Number.isFinite(r.a.rms))}
});
