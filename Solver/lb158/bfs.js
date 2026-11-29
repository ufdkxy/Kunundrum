const fs=require('fs'),vm=require('vm'),path=require('path');const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const board=Codec.decodeBoard(e.code,undefined,{});delete board.solution;
const full=Core.validateBoard({...board});
const s0=Core.createInitialState(full);
const key=s=>s.balls.map(b=>b.id+b.x+','+b.y+(b.locked?'L':'')).join(';')+JSON.stringify(s.gateActive)+JSON.stringify(s.switchOn);
const goal=process.argv[2];const maxD=+process.argv[3]||6;
let layer=[{s:s0,p:[]}];const seen=new Set([key(s0)]);
for(let d=1;d<=maxD;d++){const nxt=[];
 for(const {s,p} of layer){for(const b of s.balls){if(b.locked)continue;for(const dir of 'udlr')for(let ph=0;ph<4;ph++){
   const r=Core.applyMoveAtPhase(s,full,b.id,dir,ph);if(r.kind!=='ok')continue;const k=key(r.state);if(seen.has(k))continue;seen.add(k);
   const np=p.concat([b.id+dir+ph+'@'+r.record.to.x+','+r.record.to.y]);
   if(goal==='S2'&&r.state.switchOn.S2||goal==='S1'&&r.state.switchOn.S1){console.log('depth',d,np.join(' '));process.exit(0);}
   nxt.push({s:r.state,p:np});}}}
 layer=nxt;console.log('d',d,layer.length);}
