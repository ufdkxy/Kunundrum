'use strict';
const fs=require('fs'),vm=require('vm'),path=require('path');
const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const b0=Codec.decodeBoard(e.code,undefined,{});
const base=JSON.parse(JSON.stringify(b0));delete base.solution;
base.gates=[];base.switches=[];base.walls.push({x:11,y:6});
// region cells and model
const cells=[];for(let x=2;x<=4;x++)for(let y=1;y<=5;y++)cells.push([x,y]);cells.push([2,6],[3,6],[4,6]);
const key=(x,y)=>x+','+y;const inReg=new Set(cells.map(c=>key(...c)));
const DIR={u:[0,1],d:[0,-1],l:[-1,0],r:[1,0]};
const goalOf={R:'2,1',G:'4,4',B:'4,1',Y:'2,4'};
function model(occ,start,hd,moved){ // occ: Set of keys; returns [{kind,cell}]
  let cur=start;const [dx,dy]=DIR[hd];
  for(;;){const nx=[cur[0]+dx,cur[1]+dy];
    if(inReg.has(key(...nx))){ if(occ.has(key(...nx)))break; if(nx[0]===3&&nx[1]===5)return [{kind:'RIGHT'},{kind:'STOP',cell:key(...nx)}]; cur=nx;moved=true;}
    else{ if(cur[0]===4&&cur[1]===6&&(hd==='r'||hd==='u'))return [{kind:'EXIT'}]; break;}}
  return moved?[{kind:'STOP',cell:key(...cur)}]:[];}
let bad=0,tests=0;const rnd=n=>Math.floor(Math.random()*n);
const colors=['R','R','G','G','B','B','Y','Y'];
function run(moverColor,regionBalls,startCell,hd,entryStart){
  // build board: balls: region balls + mover, rest in shaft
  const shaft=[[7,2],[7,3],[7,4],[7,5],[8,2],[8,3],[8,4],[8,5]];
  const balls=[];const avail={R:2,G:2,B:2,Y:2};
  const place=(c,x,y)=>{balls.push({x,y,color:c});avail[c]--;};
  place(moverColor,startCell[0],startCell[1]);
  for(const [c,cell] of regionBalls){ if(avail[c]<=0)return null; place(c,cell[0],cell[1]);}
  let si=0;for(const c of 'RGBY')while(avail[c]>0){balls.push({x:shaft[si][0],y:shaft[si][1],color:c});si++;avail[c]--;}
  const bd=JSON.parse(JSON.stringify(base));bd.balls=balls;
  let full;try{full=Core.validateBoard({...bd,id:'t',title:'t'});}catch(err){return null;}
  const st=Core.createInitialState(full);
  const ref=full.balls[0].id; // mover first in list? find by position
  const mv=full.balls.find(b=>b.x===startCell[0]&&b.y===startCell[1]);
  let res;
  try{res=Core.applyMove(st,full,mv.id,hd,[]);}catch(err){return {err:String(err)};}
  return {res,full,mv};
}
const occupiedOK=(cell,set)=>!set.has(key(...cell));
for(let it=0;it<4000;it++){
  const k=rnd(4);const picks=new Set();const rb=[];
  const mode=rnd(3); // 0 internal move,1 E1 from (5,6) l,2 E2 from (4,8) d
  let moverColor='RGBY'[rnd(4)];
  let startCell,hd;
  for(let j=0;j<k;j++){const c=cells[rnd(cells.length)];if(picks.has(key(...c)))continue;picks.add(key(...c));rb.push(['RGBY'[rnd(4)],c]);}
  if(mode===0){const c=cells[rnd(cells.length)];if(picks.has(key(...c)))continue;if(goalOf[moverColor]===key(...c))continue;startCell=c;hd='udlr'[rnd(4)];
    if(hd==='r'&&startCell[1]===6)continue; // crosses rotating arrows in the hall
  }
  else if(mode===1){startCell=[5,6];hd='l';}
  else {startCell=[4,8];hd='d';}
  if(mode!==0&&picks.has('4,6'))continue;
  const r=run(moverColor,rb,startCell,hd);if(!r||r.err){continue;}
  const out=r.res;if(!out||out.kind!=='ok'){ // blocked first step => no-op
     const occ=new Set(picks);const m=model(occ,mode===0?startCell:(mode===1?[4,6]:[4,6]),hd,mode!==0);
     if(mode===0&&m.length===0)continue; if(mode!==0&&(picks.has('4,6'))) continue;
     console.log('engine non-ok',out&&out.kind,'but model',JSON.stringify(m),startCell,hd,JSON.stringify(rb));bad++;continue;}
  tests++;
  const to=out.record.to;const occ=new Set(picks);
  let preds;
  if(mode===0)preds=model(occ,startCell,hd,false);
  else if(mode===1){ if(occ.has('4,6'))continue; preds=model(occ,[4,6],'l',true);}
  else { if(occ.has('4,6'))continue; preds=model(occ,[4,6],'d',true);}
  let okm=false;
  for(const p of preds){
    if(p.kind==='STOP'&&key(to.x,to.y)===p.cell)okm=true;
    if(p.kind==='RIGHT'&&to.x>=11)okm=true;
    if(p.kind==='EXIT'&&!inReg.has(key(to.x,to.y)))okm=true;
  }
  // docking check
  if(okm){const stp=preds.find(p=>p.kind==='STOP'&&key(to.x,to.y)===p.cell);
    if(stp){const wantDock=(goalOf[moverColor]===stp.cell);const docked=out.events.some(s=>/docked/.test(s));if(wantDock!==docked){okm=false;}}}
  if(!okm){bad++;console.log('MISMATCH',moverColor,startCell,hd,JSON.stringify(rb),'engine to',to.x,to.y,'model',JSON.stringify(preds));}
}

// E3 returns: mover starts in the right region, enters T2, exits at T1 (3,5) heading hd
let t3=0,b3=0;
for(let it=0;it<2000;it++){
  const picks=new Set();const rb=[];const k=rnd(4);
  for(let j=0;j<k;j++){const c=cells[rnd(cells.length)];if(picks.has(key(...c)))continue;picks.add(key(...c));rb.push(['RGBY'[rnd(4)],c]);}
  const cfg=[[[12,6],'d'],[[12,4],'u'],[[13,5],'l'],[[11,5],'r']][rnd(4)];
  const moverColor='RGBY'[rnd(4)];
  const r=run(moverColor,rb,cfg[0],cfg[1]);if(!r||r.err)continue;
  const out=r.res;t3++;
  const occ=new Set(picks);
  if(occ.has('3,5')){ // exit blocked: expect stop at entrance (12,5) or no move
    if(out.kind==='ok'&&out.record.to.x<11){b3++;console.log('E3 blocked mismatch',JSON.stringify(rb),cfg);}
    continue;}
  if(out.kind!=='ok'){ // no-op only if exit cell then blocked? model: slide from T1 with moved=true always returns >=1 outcome
    b3++;console.log('E3 non-ok',cfg,JSON.stringify(rb));continue;}
  const preds=model(occ,[3,5],cfg[1],true);const to=out.record.to;
  const ok=preds.some(p=>p.kind==='STOP'&&p.cell===key(to.x,to.y));
  if(!ok){b3++;console.log('E3 MISMATCH',cfg,JSON.stringify(rb),'engine',to.x,to.y,'model',JSON.stringify(preds));}
}
console.log('E3 tests',t3,'mismatches',b3);
console.log('tests',tests,'mismatches',bad);
