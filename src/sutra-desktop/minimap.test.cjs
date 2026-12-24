'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{place,LH}=require('./src-sutra/minimap.cjs');
test('short file: slider covers exactly the visible lines',()=>{
 const p=place({lines:100,first:10,last:40,height:600,ratio:.14});assert.deepEqual([p.top,p.h,p.offset],[10*LH,30*LH,0]);
});
test('long file: slider spans the whole track and stays over the visible lines',()=>{
 const x={lines:5000,height:600};
 for(const [first,ratio] of [[0,0],[2480,.5],[4960,1]]){
  const p=place({...x,first,last:first+40,ratio});assert(p.top>=0&&p.top+p.h<=600.001);assert(Math.abs(p.top+p.offset-first*LH)<=LH*2,JSON.stringify(p));
 }
 assert.equal(place({...x,first:4960,last:5000,ratio:1}).offset,5000*LH-600);
});
test('everything visible: nothing to drag',()=>assert.equal(place({lines:10,first:0,last:10,height:600,ratio:0}).track,0));
