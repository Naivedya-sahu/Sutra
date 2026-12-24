'use strict';
// Code map beside the editor, as in VS Code: click to jump, drag the slider, or scroll over it.
const LH=3,CW=1.15,W=88;
/* Where the slider and the drawn part sit. Lines are zero-based and may be fractional. */
function place({lines,first,last,height,ratio}){
 const total=lines*LH,h=Math.min(height,Math.max(14,(last-first)*LH)),track=Math.max(0,Math.min(total,height)-h);
 const top=total>height?ratio*track:Math.min(first*LH,track),offset=total>height?Math.max(0,Math.min(first*LH-top,total-height)):0;
 return {top,h,track,offset};
}
function attach(cm,host,colours){
 const c=host.createEl('canvas',{cls:'su-code-map',attr:{'aria-hidden':'true'}}),s=cm.scrollDOM;
 let queued=0,grab=null,inks={},theme='';
 const lineAt=y=>{const b=cm.lineBlockAtHeight(y);return cm.state.doc.lineAt(b.from).number-1+Math.max(0,Math.min(1,(y-b.top)/(b.height||1)))};
 const max=()=>Math.max(0,s.scrollHeight-s.clientHeight);
 const at=()=>place({lines:cm.state.doc.lines,first:lineAt(s.scrollTop),last:lineAt(s.scrollTop+s.clientHeight),height:c.clientHeight,ratio:max()?s.scrollTop/max():0});
 const ink=cls=>{
  if(theme!==document.body.className){theme=document.body.className;inks={}}
  if(!inks[cls]){const p=host.createSpan({cls});inks[cls]=getComputedStyle(p).color;p.remove()}
  return inks[cls];
 };
 const paint=()=>{
  queued=0;const H=c.clientHeight;if(!H||!c.isConnected)return;
  const dpr=window.devicePixelRatio||1,g=c.getContext('2d'),doc=cm.state.doc,p=at(),field=cm.state.field(colours,false);
  c.width=W*dpr;c.height=H*dpr;g.scale(dpr,dpr);
  const mark=(text,from,y)=>{for(const m of text.matchAll(/\S+/g)){const x=(from+m.index)*CW+4;if(x<W)g.fillRect(x,y,Math.max(1,m[0].length*CW-.4),LH-1)}};
  for(let i=Math.floor(p.offset/LH);i<doc.lines&&i*LH-p.offset<H;i++){
   const l=doc.line(i+1),y=i*LH-p.offset,text=l.text.slice(0,W);if(!text.trim())continue;
   g.globalAlpha=.4;g.fillStyle=ink('su-tok-text');mark(text,0,y);
   g.globalAlpha=.85;field?.between(l.from,l.from+text.length,(a,b,d)=>{const x=Math.max(0,a-l.from);g.fillStyle=ink(d.spec.class);mark(text.slice(x,b-l.from),x,y)});
  }
  g.globalAlpha=grab?.34:.2;g.fillStyle=ink('su-tok-text');g.fillRect(0,p.top,W,p.h);
 };
 const draw=()=>{queued||=requestAnimationFrame(paint)};
 c.onpointerdown=e=>{
  if(e.button)return;e.preventDefault();const p=at(),y=e.offsetY;
  if(y<p.top||y>p.top+p.h){const n=Math.min(cm.state.doc.lines,Math.floor((y+p.offset)/LH)+1);s.scrollTop=cm.lineBlockAt(cm.state.doc.line(n).from).top-s.clientHeight/2}
  grab={y:e.clientY,from:s.scrollTop};c.setPointerCapture(e.pointerId);draw();
 };
 c.onpointermove=e=>{if(!grab)return;const {track}=at();if(track)s.scrollTop=grab.from+(e.clientY-grab.y)*max()/track};
 c.onpointerup=c.onpointercancel=()=>{grab=null;draw()};
 c.onwheel=e=>{e.preventDefault();s.scrollTop+=e.deltaY*(e.deltaMode===1?20:1)};
 s.addEventListener('scroll',draw,{passive:true});const seen=new ResizeObserver(draw);seen.observe(c);draw();
 return {draw,remove(){seen.disconnect();s.removeEventListener('scroll',draw);cancelAnimationFrame(queued);c.remove()}};
}
module.exports={attach,place,LH};
