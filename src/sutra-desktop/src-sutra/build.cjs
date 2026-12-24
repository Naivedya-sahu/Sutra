const fs=require('fs');process.chdir(__dirname);
const esbuild=require('esbuild'),guard=require('./build-guard.cjs'),{createHash}=require('crypto');
const licence=(...names)=>({js:'/* '+names.map(f=>f+'\n'+fs.readFileSync('node_modules/'+f,'utf8')).join('\n').replaceAll('*/','* /')+'\n*/'});
const bundle=options=>{const built=esbuild.buildSync({write:false,metafile:true,bundle:true,legalComments:'inline',...options});guard(built.metafile);return built.outputFiles[0].contents};
const node={platform:'node',format:'cjs',target:'node20'};
fs.mkdirSync('dist/parts',{recursive:true});
// Parts are read by parts.cjs on first use. Each one can be built and tested without the rest.
const parts={
 three:{entryPoints:['node_modules/three/build/three.cjs'],banner:licence('three/LICENSE')},
 'pdf-lib':{entryPoints:['node_modules/pdf-lib/cjs/index.js'],banner:licence('pdf-lib/LICENSE.md')},
};
const hashes={};
for(const [name,options] of Object.entries(parts)){const code=bundle({...node,minify:true,outfile:`dist/parts/${name}.js`,...options});fs.writeFileSync(`dist/parts/${name}.js`,code);hashes[name]=createHash('sha256').update(code).digest('hex')}
const worker=bundle({entryPoints:['voice-worker.cjs'],outfile:'dist/voice-worker.js',platform:'browser',format:'iife',target:'chrome120',minify:true,conditions:['onnxruntime-web-use-extern-wasm']});
fs.writeFileSync('dist/voice-worker.js',worker);
fs.writeFileSync('dist/main.js',bundle({...node,entryPoints:['main.js'],outfile:'dist/main.js',external:['obsidian','electron','@codemirror/*','@lezer/*'],alias:{three:'./part-three.cjs','pdf-lib':'./part-pdf-lib.cjs'},define:{SUTRA_PARTS:JSON.stringify(JSON.stringify(hashes)),SUTRA_VOICE:JSON.stringify(createHash('sha256').update(worker).digest('hex'))},banner:licence('fflate/LICENSE')}));
fs.writeFileSync('dist/library.json',JSON.stringify(require('./pack-library.cjs')()));
for(const name of ['manifest.json','styles.css'])fs.copyFileSync(name,'dist/'+name);
