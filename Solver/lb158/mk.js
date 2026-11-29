'use strict';
const fs=require('fs'),vm=require('vm'),path=require('path');
const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const extra={};const b0=Codec.decodeBoard(e.code,undefined,extra);
const clone=o=>JSON.parse(JSON.stringify(o));
function variant(never,wallCell,floorGates,wallGate){
  const b=clone(b0);delete b.solution;
  b.switches=b.switches.filter(s=>s.id!==never);
  const drop=new Set([...floorGates,wallGate]);
  b.gates=b.gates.filter(g=>!drop.has(g.id));
  b.walls.push(wallCell);
  return b;
}
const out={};
out.N1=variant('S1',{x:11,y:6},['G1','G2','G3'],'G8');
out.N2=variant('S2',{x:4,y:6},['G4','G5','G6'],'G7');
out.full=clone(b0);delete out.full.solution;
for(const k of Object.keys(out)){
  const code=Codec.encodeBoard(out[k]);
  const back=Codec.decodeBoard(code);
  console.log(k,code.length,'gates',back.gates.length,'switches',back.switches.length,'walls',back.walls.length);
  fs.writeFileSync(`${process.argv[2]}/${k}.k4`,code);
}
