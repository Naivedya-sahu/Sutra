const test=require('node:test'),a=require('node:assert/strict');
const code=require('node:fs').readFileSync(require.resolve('./src-sutra/main.js'),'utf8');
const pick=(start,end)=>{const i=code.indexOf(start),j=code.indexOf(end,i+start.length);a.ok(i>=0&&j>i);return code.slice(i,j)};
const methods=pick('  assessmentValues(d){','  async gradebook(')+pick('  async newTopic(c, v) {','\n  /* JOURNAL');
const view=new (Function(pick('const safeName =','\n')+'\nreturn class {\n'+methods+'\n}')())();
const grade=(score,maximum='10',weight='')=>view.assessmentValues({score,maximum,weight});
test('missing is not a zero, and four-place weights have strict boundaries',()=>{
 a.equal(grade('').score,null);a.equal(grade('0').score,0);a.equal(grade('1','2','100').weight,100);
 for(const args of [['0','0'],['1','2','100.0001'],['1.23456'],[NaN],[true],['','1000000001']])a.throws(()=>grade(...args));
});
for(const [label,score,maximum,weight,expected] of [
 ['ungraded','','100','',{score:null,maximum:100,weight:null}],
 ['zero','0','50','',{score:0,maximum:50,weight:null}],
 ['fractional full marks','3.75','3.75','75.5',{score:3.75,maximum:3.75,weight:75.5}],
 ['above maximum','10.5','10','',/maximum must be positive and at least the score/],
 ['negative','-1.0','10','',/Invalid score/],
 ['exponent within range','1e3','1000','',/Invalid score/]
])test(`assessment: ${label}`,()=>{
 if(expected instanceof RegExp)a.throws(()=>grade(score,maximum,weight),expected);
 else a.deepEqual(grade(score,maximum,weight),expected);
});
test('a topic cannot take over the syllabus file, including after sanitization',async()=>{
 const calls=[];view.S={P:{knowledge:'Courses'},createNote:async(...args)=>calls.push(args)};
 const c={name:'Signals'};
 for(const title of ['Syllabus','syllabus','Syll#abus'])await a.rejects(async()=>view.newTopic(c,title),/syllabus/i);
 await view.newTopic(c,'Filters');a.equal(calls.length,1);a.equal(calls[0][1],'Filters');
});
