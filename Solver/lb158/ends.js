const fs=require('fs'),vm=require('vm'),path=require('path');const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const b0=Codec.decodeBoard(e.code,undefined,{});delete b0.solution;
const res={};
for(const col of 'RGBY')for(const gs of [0,1,2,3])for(let x=7;x<=8;x++)for(let y=2;y<=5;y++){
 const b=JSON.parse(JSON.stringify(b0));b.balls=[{x,y,color:col,id:'M'}];
 // add a dummy second ball per colour not needed; keep others out
 b.goals=b.goals.filter(g=>g.color===col);if(b.goals.length>1)b.goals=b.goals.slice(0,1);
 let full;try{full=Core.validateBoard({...b});}catch(err){res.err=String(err);continue;}
 const st=Core.createInitialState(full);
 st.gateActive.G7=!!(gs&1);st.gateActive.G8=!!(gs&2);
 for(const d of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,full.balls[0].id,d,ph);if(r.kind==='ok'){const k=r.record.to.x+','+r.record.to.y;(res[k]=res[k]||new Set()).add(col+x+y);}}}
console.log(Object.entries(res).map(([k,v])=>k+':'+(v.size||v)).join(' '));
