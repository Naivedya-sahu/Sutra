const test=require('node:test'),a=require('node:assert/strict');
const lab=()=>require('./src-sutra/design.cjs');
test('3MF reads bounded plate PNG only; rejects missing, oversized and malformed thumbnails',()=>{
 const {zipSync}=require('./src-sutra/node_modules/fflate');const {plate}=lab();
 const thumb=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 const zip=png=>zipSync({'Metadata/plate_1.png':png});
 a.deepEqual(Buffer.from(plate(zip(thumb))),thumb);
 for(const bad of [zipSync({'random':thumb}),zip(Buffer.alloc(2000001)),zip(Buffer.alloc(4))])a.throws(()=>plate(bad));
});
test('KiCad schematic excludes library internals; PCB reports routes and outline',()=>{
 const {kicad}=lab();
 const sch=kicad('(kicad_sch (lib_symbols (symbol "X")) (symbol (lib_id "Device:R")(at 4 5 0)(property "Reference" "R1")) (wire (pts(xy 1 2)(xy 4 5))))');
 a.equal(sch.labels[0][2],'R1');a.equal(sch.lines.length,1);
 const pcb=kicad('(kicad_pcb (gr_rect(start 0 0)(end 30 20)(layer "Edge.Cuts"))(segment(start 2 2)(end 4 4)(layer "F.Cu")))');
 a.equal(pcb.lines.length,5);
 for(const s of ['(pcb)', '(kicad_pcb (segment(start NaN 2)(end 3 4)))','(kicad_sch','('.repeat(150)])a.throws(()=>kicad(s));
});
test('STL checks binary length and finite vertices',()=>{
 const {stl}=lab(),b=Buffer.alloc(134);b.writeUInt32LE(1,80);b.writeFloatLE(1,108);b.writeFloatLE(1,124);
 a.equal(stl(b).length,9);a.throws(()=>stl(b.subarray(1)));b.writeFloatLE(NaN,96);a.throws(()=>stl(b));
});
test('project zip preserves three files and edited section',()=>{
 const {project,pack}=lab(),{unzipSync,strFromU8}=require('./src-sutra/node_modules/fflate');
 const files={...project,'body.tex':'edited'};const out=unzipSync(pack(files));
 a.deepEqual(Object.keys(out).sort(),['body.tex','figure.tex','main.tex']);a.equal(strFromU8(out['body.tex']),'edited');
 a.match(project['main.tex'],/\\input\{body/);a.throws(()=>pack({...files,'../a.tex':'no'}));
});
