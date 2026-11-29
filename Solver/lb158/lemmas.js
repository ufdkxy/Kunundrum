'use strict';
// Machine checks of the board facts behind hand lemmas 1-4 of 15.8.md (engine.js; a lone ball, every other ball is at most a single blocker).
const fs=require('fs'),vm=require('vm'),path=require('path');const repo=path.join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const full=Core.validateBoard(JSON.parse(JSON.stringify(Codec.decodeBoard(e.code,undefined,{}))));
const init=Core.createInitialState(full);const wall=new Set(full.walls.map(w=>w.x+','+w.y));
const cells=[];for(let x=1;x<=full.width;x++)for(let y=1;y<=full.height;y++)if(!wall.has(x+','+y))cells.push([x,y]);
const inWing=(x,y)=>(x>=2&&x<=4&&y<=6)||(x>=11&&x<=13&&y<=6);
const COLORS='RGBY';const other=c=>COLORS[(COLORS.indexOf(c)+1)%4];
const goalOf=(c,x,y)=>full.goals.some(g=>g.color===c&&g.x===x&&g.y===y);
function mk(ball,bl,gate,sw){const st={...init,gateActive:{...gate},switchOn:{...sw},balls:[{...ball,locked:false}]};if(bl)st.balls.push({id:'X',color:other(ball.color),x:bl[0],y:bl[1],locked:false});return st;}
const blockers=(x,y)=>[null,...cells.filter(([a,b])=>!(a===x&&b===y))];
let ok=true;const rep=(n,pass,msg)=>{console.log((pass?'PASS ':'FAIL ')+n+(msg?' - '+msg:''));if(!pass)ok=false;};

// ---- Lemma 1: no ball can dock on its first move (any gate state, any single blocker, any phase)
{let docks=0,calls=0;const ids=full.gates.map(g=>g.id);
 for(const b of init.balls){for(let mask=0;mask<(1<<ids.length);mask++){const gate={};ids.forEach((id,i)=>gate[id]=!!(mask>>i&1));
  for(const bl of blockers(b.x,b.y)){const st=mk(b,bl,gate,init.switchOn);
   for(const d of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,b.id,d,ph);calls++;if(r.kind!=='ok')continue;
    const m=r.state.balls.find(q=>q.id===b.id);if(m.locked)docks++;}}}}
 rep('Lemma 1: no ball docks on its first move',docks===0,calls+' first moves tried, '+docks+' docks');}

// ---- Lemma 2: lone presser, minimum moves for k presses and a dock (G7/G8 forced open = relaxation)
function presser(color,sw,k){const starts=init.balls.filter(b=>b.color===color);let best=1e9;
 for(const s0 of starts){const open=(st)=>{const g={...st.gateActive};g.G7=false;g.G8=false;return g;};
  const key=(st,p)=>{const b=st.balls[0];return b.x+','+b.y+','+(b.locked?1:0)+','+JSON.stringify(st.switchOn)+','+p;};
  let layer=[{st:{...mk(s0,null,init.gateActive,init.switchOn)},p:0}];const seen=new Set([key(layer[0].st,0)]);
  for(let d=1;d<=14&&layer.length;d++){const nxt=[];
   for(const {st,p} of layer){const b=st.balls[0];for(const bl of blockers(b.x,b.y)){const s2=mk(b,bl,open(st),st.switchOn);
    for(const dir of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(s2,full,b.id,dir,ph);if(r.kind!=='ok')continue;
     const np=p+(r.state.switchOn[sw]!==st.switchOn[sw]?1:0);const nb=r.state.balls.find(q=>q.id===b.id);
     if(nb.locked&&np>=k){best=Math.min(best,d);return best;}
     const ns={...r.state,gateActive:open(r.state),balls:[{...nb}]};const kk=key(ns,Math.min(np,k));if(seen.has(kk))continue;seen.add(kk);nxt.push({st:ns,p:Math.min(np,k)});}}}
   layer=nxt;}}
 return best;}
for(const [col,sw] of [['G','S1'],['Y','S2']])for(const k of [1,2,3]){const m=presser(col,sw,k);rep(`Lemma 2: ${col} presser, ${k} press(es): min ${m} moves >= 2k+3 = ${2*k+3}`,m>=2*k+3);}

// ---- Lemma 3 facts
{// (a) before the first press, no wing cell is reachable by any ball
 let wingHit=0,visited=new Set(),firstPress={};
 for(const b of init.balls){const seen=new Set();let layer=[mk(b,null,init.gateActive,init.switchOn)];seen.add(b.x+','+b.y);
  while(layer.length){const nxt=[];for(const st of layer){const m=st.balls[0];for(const bl of blockers(m.x,m.y)){const s2=mk(m,bl,st.gateActive,st.switchOn);
   for(const dir of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(s2,full,m.id,dir,ph);if(r.kind!=='ok')continue;
    const nb=r.state.balls.find(q=>q.id===m.id);
    if(r.state.switchOn.S1!==init.switchOn.S1||r.state.switchOn.S2!==init.switchOn.S2){const sw=r.state.switchOn.S1!==init.switchOn.S1?'S1':'S2';(firstPress[sw]=firstPress[sw]||new Set()).add(b.color);continue;}
    if(inWing(nb.x,nb.y))wingHit++;const k=nb.x+','+nb.y;if(seen.has(k))continue;seen.add(k);nxt.push({...mk(nb,null,init.gateActive,init.switchOn)});}}}layer=nxt;}}
 rep('Lemma 3a: before the first press no ball reaches a wing cell',wingHit===0,wingHit+' wing landings; first press of S1 possible by '+[...(firstPress.S1||[])]+', of S2 by '+[...(firstPress.S2||[])]);
 // (b) what a first press does (from the board data): gates toggled, initial states
 const act=Object.fromEntries(full.gates.map(g=>[g.id,g.active]));const ctl=Object.fromEntries(full.switches.map(s=>[s.id,s.controls]));
 rep('Lemma 3b: S1 first press closes G1-G3 (left row 3) and opens G8; S2 closes G4-G6 and opens G7',
  ['G1','G2','G3'].every(g=>ctl.S1.includes(g)&&!act[g])&&ctl.S1.includes('G8')&&act.G8&&['G4','G5','G6'].every(g=>ctl.S2.includes(g)&&!act[g])&&ctl.S2.includes('G7')&&act.G7,JSON.stringify(ctl));
 // (c) with a wing's row 3 closed, a ball in its upper part cannot reach the lower pit (y<=2); with it open it can
 function lowerReach(gateOverride,x0,y0,color){const gate={...init.gateActive,...gateOverride};const seen=new Set([x0+','+y0]);let layer=[[x0,y0]],low=false;
  while(layer.length){const nxt=[];for(const [x,y] of layer)for(const bl of blockers(x,y)){const st=mk({id:'M',color,x,y},bl,gate,init.switchOn);
   for(const dir of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,'M',dir,ph);if(r.kind!=='ok')continue;const nb=r.state.balls.find(q=>q.id==='M');
    if(nb.y<=2&&nb.x<=4)low=true;if(!(nb.x>=2&&nb.x<=4&&nb.y>=4&&nb.y<=6))continue;const k=nb.x+','+nb.y;if(seen.has(k))continue;seen.add(k);nxt.push([nb.x,nb.y]);}}layer=nxt;}return low;}
 let sealed=true,open=false;for(const c of COLORS)for(const [x,y] of [[3,5],[2,6],[4,4],[2,4],[3,4],[2,5],[4,5],[3,6]]){if(lowerReach({G1:true,G2:true,G3:true,G7:false},x,y,c))sealed=false;if(lowerReach({G1:false,G2:false,G3:false,G7:false},x,y,c))open=true;}
 rep('Lemma 3c: left row 3 closed seals the lower pit (and open it is reachable)',sealed&&open,'sealed='+sealed+' open-reachable='+open+' (right wing is the mirror)');
 rep('Lemma 3d: all four lower-pit goals are on y=1, below row 3',full.goals.filter(g=>g.y===1).length===4&&full.goals.filter(g=>g.y===1).every(g=>g.y<3));}

// ---- Lemma 4 facts: only green balls reach S1, only yellow balls reach S2
for(const c of COLORS){let hit1=false,hit2=false;for(const b of init.balls.filter(q=>q.color===c)){const seen=new Set([b.x+','+b.y]);let layer=[[b.x,b.y]];const gate={...init.gateActive,G7:false,G8:false};
  while(layer.length){const nxt=[];for(const [x,y] of layer)for(const bl of blockers(x,y)){const st=mk({id:'M',color:c,x,y},bl,gate,init.switchOn);for(const dir of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,'M',dir,ph);if(r.kind!=='ok')continue;const nb=r.state.balls.find(q=>q.id==='M');
    if(r.state.switchOn.S1!==init.switchOn.S1)hit1=true;if(r.state.switchOn.S2!==init.switchOn.S2)hit2=true;const k=nb.x+','+nb.y;if(seen.has(k))continue;seen.add(k);nxt.push([nb.x,nb.y]);}}layer=nxt;}}
 rep(`Lemma 4 fact: colour ${c} can press S1=${hit1} S2=${hit2}`,c==='G'?(hit1&&!hit2):c==='Y'?(hit2&&!hit1):(!hit1&&!hit2));}
console.log(ok?'ALL PASS':'SOME FAILED');
