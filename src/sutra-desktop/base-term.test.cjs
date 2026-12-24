const assert=require('node:assert/strict'),{term}=require('./src-sutra/planning.cjs');
const a={id:'A',credits:3,grade:8},b={id:'B',credits:1,grade:null};
assert.deepEqual(term([a,b],10,8),{gpa:null,low:6,high:8.5,needed:8,missing:1});
assert.equal(term([a,{...b,grade:0}],10,9).gpa,6);
assert.equal(term([a,{...b,grade:10}],10,null).gpa,8.5);
assert.equal(term([a,b],10,9).needed,12);
for(const row of [a,{...b,credits:0},{...b,grade:''},{...b,grade:11}])assert.throws(()=>term([a,row],10,null));
assert.throws(()=>term([a],null,null));assert.throws(()=>term([],10,null));
console.log('TERM_OK');