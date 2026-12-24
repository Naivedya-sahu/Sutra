'use strict';
// Runs one voice model away from the window. Obsidian's workers carry Node's `process`; with it the runtime would look for Node's files instead of ours.
self.process=undefined;
const ort=require('onnxruntime-web/wasm'),{supertonic,pocket}=require('./voice-say.cjs'),{moonshine,indicconformer,hear}=require('./voice-hear.cjs');
let model,queue=Promise.resolve();
const jobs={
 async open({name,files,mjs,wasm,threads}){
  Object.assign(ort.env.wasm,{numThreads:threads,wasmBinary:wasm,wasmPaths:{mjs:URL.createObjectURL(new Blob(['globalThis.process=undefined;\n',mjs],{type:'text/javascript'}))}});ort.env.logLevel='error';
  for(const f in files)files[f]=new Uint8Array(files[f]);
  const open=async f=>{const s=await ort.InferenceSession.create(files[f],{executionProviders:['wasm']});delete files[f];return s}; // the session holds its own copy
  model=await {supertonic,pocket,moonshine,indicconformer}[name](ort,open,files);
 },
 say:({text,...how},emit)=>model(text,how,(audio,rate)=>emit([audio,rate],[audio.buffer])),
 hear:({audio})=>hear(model,audio),
};
self.onmessage=({data:{id,job,...x}})=>{queue=queue.then(async()=>{
 try{self.postMessage({id,done:true,value:await jobs[job](x,(part,move)=>self.postMessage({id,part},move))})}catch(e){self.postMessage({id,error:e.message||String(e)})}
})};
