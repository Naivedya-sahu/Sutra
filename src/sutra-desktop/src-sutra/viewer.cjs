'use strict';
const {kicad,stl,plate}=require('./design.cjs');
function drawBoard(canvas,board){
 const ctx=canvas.getContext('2d');ctx.fillStyle='#102233';ctx.fillRect(0,0,canvas.width,canvas.height);
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 function include([x,y]){left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom)}
 board.lines.forEach(([a,b])=>{include(a);include(b)});board.labels.forEach(include);
 const scale=Math.min(1080/Math.max(1,right-left),540/Math.max(1,bottom-top));
 const xy=([x,y])=>[640+(x-(left+right)/2)*scale,320+(y-(top+bottom)/2)*scale];
 ctx.lineCap='round';ctx.lineWidth=4;
 for(const [a,b,l] of board.lines){ctx.strokeStyle=({'F.Cu':'#fb966b','B.Cu':'#6eb4ff','Edge.Cuts':'#ffcf72'})[l]||'#54dfbd';ctx.beginPath();ctx.moveTo(...xy(a));ctx.lineTo(...xy(b));ctx.stroke()}
 ctx.font='20px monospace';ctx.fillStyle='#e8f4fa';
 for(const p of board.labels){const [x,y]=xy(p);ctx.beginPath();ctx.arc(x,y,6,0,2*Math.PI);ctx.fill();ctx.fillText(p[2],x+10,y-9)}
 return `${board.lines.length} straight lines · ${board.labels.length} markers. Simplified map only: no symbol shapes, pads, fills or arcs. Use KiCad plots for detail.`;
}
function model(canvas,points){
 const T=require('three'),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(points,3));geo.center();geo.computeBoundingSphere();geo.computeVertexNormals();
 const radius=geo.boundingSphere.radius;if(!(radius>0))throw Error('Empty mesh.');
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,1,-1,.01,10);camera.position.z=4;
 const mat=new T.MeshStandardMaterial({color:0x57cfc2,side:T.DoubleSide,flatShading:true,roughness:0.62});
 const mesh=new T.Mesh(geo,mat);mesh.scale.setScalar(.88/radius);scene.add(mesh,new T.AmbientLight(0xffffff,1));
 const sun=new T.DirectionalLight(0xfff5e8,3);sun.position.set(3,5,4);scene.add(sun);
 const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(canvas.width,canvas.height);renderer.setClearColor(0x102233);
 const ctx=canvas.getContext('2d');function paint(){renderer.render(scene,camera);ctx.drawImage(renderer.domElement,0,0)}
 function reset(){mesh.rotation.set(-1.05,0,.45,'XYZ');camera.zoom=1;camera.updateProjectionMatrix();paint()}
 function rotate(dx,dy){mesh.rotateOnWorldAxis(new T.Vector3(0,1,0),dx);mesh.rotateOnWorldAxis(new T.Vector3(1,0,0),dy);paint()}
 function zoom(step){camera.zoom=Math.max(.3,Math.min(6,camera.zoom*step));camera.updateProjectionMatrix();paint()}
 reset();canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))rotate(e.movementX*.01,e.movementY*.01)};
 canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.1:1/1.1)};
 return {reset,rotate,zoom,close(){canvas.onpointerdown=canvas.onpointermove=canvas.onwheel=null;geo.dispose();mat.dispose();renderer.dispose();renderer.forceContextLoss()}};
}
function open(app,p,first){
 const {Modal,Notice}=require('obsidian'),m=new Modal(app);m.open();m.setTitle(`${p?p.title:'Documentation'} · Design preview`);m.modalEl.style.width='min(94vw,960px)';
 const root=m.contentEl;root.addClass('su-studio');root.createEl('p',{text:'Local only · KiCad PCB / schematic map or SVG plot · STL from Onshape, Bambu Studio or OrcaSlicer · 3MF plate thumbnail. No CAD edits or slicing.'});
 const bar=root.createDiv('su-dev-bar'),input=bar.createEl('input',{attr:{type:'file',accept:'.kicad_pcb,.kicad_sch,.stl,.3mf,.svg','aria-label':'Design file'}});
 const status=root.createEl('p',{attr:{role:'status'},text:'Choose a file up to 16 MB. Review samples are in Design samples.'});
 const canvas=root.createEl('canvas',{attr:{width:'1280',height:'640','aria-label':'Design preview'}});canvas.hidden=true;canvas.style.cssText='width:100%;touch-action:none;border-radius:8px';
 const tools=root.createDiv('su-dev-bar');let scene,turn=0,link;
 const button=(text,fn)=>{const b=tools.createEl('button',{text});b.onclick=fn;return b};
 const controls=[button('Rotate left',()=>scene.rotate(-.35,0)),button('Tilt',()=>scene.rotate(0,.35)),button('Zoom in',()=>scene.zoom(1.2)),button('Zoom out',()=>scene.zoom(1/1.2)),button('Fit',()=>scene.reset())];
 const save=button('Save PNG to vault',async()=>{
  const t=turn;save.disabled=true;
  try{
   const blob=await new Promise(resolve=>canvas.toBlob(resolve));const bytes=await blob.arrayBuffer();if(t!==turn)return;
   const base=p?p.file.path.replace(/\.md$/i,''):'Design';
   if(p&&app.vault.getAbstractFileByPath(p.file.path)!==p.file)throw Error();
   const path=`${base}-view-${Date.now()}.png`;await app.vault.createBinary(path,bytes);
   if(t!==turn)return new Notice('PNG saved: '+path); // another design is on screen now
   const embed=app.fileManager.generateMarkdownLink(app.vault.getAbstractFileByPath(path),p?.file.path||'');
   link?.remove();link=root.createEl('input',{attr:{readonly:'','aria-label':'Markdown embed'}});link.style.width='100%';link.value=embed.startsWith('!')?embed:'!'+embed;link.select();new Notice('PNG saved. Copy the embed into a note.');
  }catch{new Notice('Could not save preview. Check the vault and project.')}finally{if(t===turn)save.disabled=false}
 });
 function clear(){turn++;link?.remove();scene?.close();scene=null;canvas.hidden=true;save.disabled=true;for(const b of controls)b.disabled=true}
 clear();m.onClose=clear;
 input.onchange=()=>{const f=input.files[0];input.value='';if(f)show(f)};
 const show=async file=>{
  clear();const t=turn;status.setText('Reading local file…');
  try{
   if(file.size>16000000)throw Error('16 MB limit. Export a simplified copy.');
   const bytes=new Uint8Array(await file.arrayBuffer());if(t!==turn)return;
   const ext=file.name.split('.').pop().toLowerCase();let info;
   if(ext==='stl'){
    const points=stl(bytes);scene=model(canvas,points);for(const b of controls)b.disabled=false;
    info=`${points.length/9} triangles · Drag to orbit, scroll to zoom. STL has no unit metadata.`;
   }else if(ext==='3mf'||ext==='svg'){
    const svg=ext==='svg';const data=svg?new TextDecoder('utf8',{fatal:true}).decode(bytes).replace(/<!DOCTYPE svg PUBLIC "-\/\/W3C\/\/DTD SVG 1\.1\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.1\/DTD\/svg11\.dtd">/,''):plate(bytes);
    if(svg&&(/<!DOCTYPE|<!ENTITY|<script|<foreignObject|<image\b/i.test(data)))throw Error('Export a plain vector plot without linked images or scripts.');
    const url=URL.createObjectURL(new Blob([data],{type:svg?'image/svg+xml':'image/png'}));
    try{const img=new Image();img.src=url;await img.decode();if(t!==turn)return;
     const ctx=canvas.getContext('2d'),s=Math.min(1280/img.width,640/img.height);ctx.fillStyle=svg?'white':'#102233';ctx.fillRect(0,0,1280,640);ctx.drawImage(img,(1280-img.width*s)/2,(640-img.height*s)/2,img.width*s,img.height*s);
    }finally{URL.revokeObjectURL(url)}
    info=svg?'KiCad plot · static export':'First embedded plate thumbnail only · export STL for interactive geometry.';
   }else if(['kicad_pcb','kicad_sch'].includes(ext))info=drawBoard(canvas,kicad(new TextDecoder('utf8',{fatal:true}).decode(bytes)));
   else throw Error('Unsupported format.');
   canvas.hidden=false;save.disabled=false;status.setText(file.name+' · '+info);
  }catch(e){if(t===turn){clear();status.setText('Cannot preview: '+e.message)}}
 };
 if(first)show(first);
}
module.exports={open};
