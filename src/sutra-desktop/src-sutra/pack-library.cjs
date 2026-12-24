'use strict';
// Packs library/*.md into one library.json. Refuses text that must not ship in the plugin.
const fs=require('fs'),path=require('path');
// names that must stay out, kept in a file that is not published
const names=path.join(__dirname,'../../../tools/private-words.json'),PRIVATE=fs.existsSync(names)?new RegExp('\\b(?:'+JSON.parse(fs.readFileSync(names,'utf8')).join('|')+')\\b','i'):/(?!)/;
const BANNED=[/[A-Z]:[\\/]/,/\/(?:Users|home)\//i,PRIVATE,/[\w.+-]+@[\w-]+\.\w/,/\b\d{1,3}(?:\.\d{1,3}){3}\b/,/https?:\/\//,/\[\[/,/<\/?[a-z][^>\n]*>/i];
module.exports=function pack(dir=path.join(__dirname,'library')){
 const pages=fs.readdirSync(dir).filter(f=>/^\d\d-[a-z-]+\.md$/.test(f)).sort().map(file=>{
  const text=fs.readFileSync(path.join(dir,file),'utf8').replace(/\r\n/g,'\n').trim()+'\n',title=text.match(/^# (.+)\n\n\S/)?.[1];
  if(!title)throw Error(file+': start with "# Title", a blank line and one sentence');
  // code examples may show placeholders and links; prose may not
  const prose=text.replace(/^(`{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm,'').replace(/`[^`\n]*`/g,'');
  for(const [i,rule] of BANNED.entries()){const hit=(i<6?text:prose).match(rule);if(hit)throw Error(`${file}: "${hit[0]}" must not ship`)}
  return {id:file.slice(0,-3),title,text};
 });
 if(!pages.length)throw Error('No library pages');
 return {pages};
};
