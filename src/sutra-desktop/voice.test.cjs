// Voice: text preparation, model text codes, the file catalogue. Sound and fields are tested in Obsidian (lanes/release-20261224/voice_native.py).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=__dirname+'/src-sutra/',{plain,pieces,wav,MODELS}=require(src+'voice.cjs'),{letters,tokenizer}=require(src+'voice-say.cjs'),{parts}=require(src+'voice-hear.cjs');

test('a note is read as a person would read it',()=>{
 const md=['---','tags: [a]','---','# Lab report','','Check **bold** and _soft_ words, snake_case and 2 * 3 * 4.','- [ ] Solder header 📅 2026-12-30 🔽 [due:: 2026-12-30]','- [x] Done ✅ 2026-12-01','> [!note] Mind this','> quoted','','See [[70 Knowledge/EE/Bode plot#Gain|the plot]] and [[EE/Ohm]] or [site](https://x.org/a_b).','![[pic.png]]','```js','secret()','```','%% hidden %%','<!-- also','hidden -->','| Part | Value |','|---|---|','| R1 | 4.7k |','$$x^2$$','1. First','https://example.org/long?q=1'].join('\r\n');
 assert.equal(plain(md),['Lab report','Check bold and soft words, snake_case and 2 * 3 * 4.','Solder header 🔽','Done','Mind this','quoted','See the plot and Ohm or site.','Part, Value','R1, 4.7k','First','link'].join('\n').replace(' 🔽',''));
});
test('reading order and words survive the cut into pieces',()=>{
 const text='Short. '+'This sentence has a few plain words in it. '.repeat(12)+'\n'+'word '.repeat(120)+'end\n'+'x'.repeat(700);
 const p=pieces(text);
 assert.equal(p.join('').replace(/\s/g,''),text.replace(/\s/g,''));assert(p.every(s=>s.length&&s.length<=260),'longest '+Math.max(...p.map(s=>s.length)));assert(p[0].length<130);
 assert.deepEqual(pieces(' \n '),[]);
});
test('Supertonic gets known letters only, in the right language tag',()=>{
 const index=Array.from({length:65536},(_,i)=>i),back=t=>String.fromCharCode(...[...letters(t,'en',index)].map(Number));
 assert.equal(back('Use “this” — e.g., now 🙂'),'<en>Use "this" - for example, now.</en>');
 assert.equal(back('Why?'),'<en>Why?</en>');
 assert.equal(letters('ab','hi',[])[0],-1n);
});
test('the Pocket text codes match a hand-made model file',()=>{
 const f=x=>{const b=Buffer.alloc(4);b.writeFloatLE(x);return b},row=(s,score)=>{const t=Buffer.from(s),body=Buffer.concat([Buffer.from([10,t.length]),t,Buffer.from([21]),f(score)]);return Buffer.concat([Buffer.from([10,body.length]),body])};
 const enc=tokenizer(new Uint8Array(Buffer.concat([row('<unk>',0),row('\u2581',-3),row('\u2581ab',-1),row('a',-2),row('b',-2),row('<0xC3>',0),row('<0xA9>',0)])));
 assert.deepEqual(enc('ab'),[2]);assert.deepEqual(enc('ab ba'),[2,1,4,3]);assert.deepEqual(enc('é'),[1,5,6]);
});
test('long dictation is cut in the pauses, and silence is left out',()=>{
 const rate=16000,a=new Float32Array(45*rate);for(let i=0;i<a.length;i++)a[i]=(i>16*rate&&i<17*rate)||i>=34*rate?0:.2*Math.sin(i/7);
 const {speech:p,gaps}=parts(a);assert.equal(p.length,2);assert(p[0].audio.length>16*rate&&p[0].audio.length<17*rate,'cut at '+p[0].audio.length/rate);assert.equal(p[0].at[1],p[1].at[0]);assert.deepEqual(gaps.map(g=>g[1]),gaps.length?[45]:[]);
 assert.deepEqual(parts(new Float32Array(rate)),{speech:[],gaps:[[0,1]]});
 const speech=new Float32Array(50*rate).fill(.1);assert.equal(parts(speech).speech.reduce((n,x)=>n+x.audio.length,0),speech.length);
});
test('a copied voice is stored as a plain WAV file',()=>{
 const b=Buffer.from(wav(Float32Array.of(0,1,-1,2),24000));
 assert.equal(b.length,52);assert.equal(b.toString('latin1',0,4)+b.toString('latin1',8,12),'RIFFWAVE');assert.equal(b.readUInt32LE(24),24000);assert.deepEqual([b.readInt16LE(44),b.readInt16LE(46),b.readInt16LE(48),b.readInt16LE(50)],[0,32767,-32767,32767]);
});
test('every model is pinned: size, hash, licence, and a fixed download address',()=>{
 for(const [id,m] of Object.entries(MODELS)){
  assert(m.licence&&m.home&&m.about,id);for(const [f,[size,hash]] of Object.entries(m.files))assert(size>0&&/^[0-9a-f]{64}$/.test(hash)&&/^[\w.-]+$/.test(f),id+' '+f);
  if(m.from)assert.match(m.from,/^https:\/\/huggingface\.co\/[\w./-]+\/resolve\/[0-9a-f]{40}\//,id);
  if(id==='supertonic')for(const v in m.voices)assert(m.files[v+'.json'],v);
 }
 assert.deepEqual(Object.keys(MODELS).filter(id=>!MODELS[id].from),['supertonic','moonshine']);
});
test('the voice code opens no connection of its own',()=>{
 for(const f of ['voice.cjs','voice-say.cjs','voice-hear.cjs','voice-worker.cjs']){const s=fs.readFileSync(src+f,'utf8');assert(!/\bfetch\(|XMLHttpRequest|WebSocket/.test(s),f);assert.equal((s.match(/requestUrl\(/g)||[]).length,f==='voice.cjs'?1:0,f)}
});
