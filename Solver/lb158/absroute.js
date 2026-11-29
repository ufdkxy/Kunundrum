'use strict';
// Replays the saved 15.8 route in engine.js, maps every real state to a two10 abstract state and asks `two10 0 20 0 99 chk` whether each real move is a model step (cost 1).
const fs=require('fs'),vm=require('vm'),path=require('path'),cp=require('child_process');
const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const ex={};const board=Codec.decodeBoard(e.code,undefined,ex);
const sol=Codec.decodeRouteCode(board,ex.route);
const CM=JSON.parse(fs.readFileSync(process.argv[2]));const bin=process.argv[3];const ARR=JSON.parse(fs.readFileSync(process.argv[4]));
const cx=[],cy=[],idx={};for(let i=0;i<18;i++){let x,y;if(i<15){x=2+Math.floor(i/5);y=1+i%5;}else{x=2+(i-15);y=6;}cx[i]=x;cy[i]=y;cx[i+18]=15-x;cy[i+18]=y;}
for(let i=0;i<36;i++)idx[cx[i]+','+cy[i]]=i;
const NK={G:{cells:['1,9','1,10','2,9','2,10'],sw:'1,10'},Y:{cells:['13,9','13,10','14,9','14,10'],sw:'14,10'}};
const inShaft=(x,y)=>(x===7||x===8)&&y>=2&&y<=5;
let st=Core.createInitialState(board);const left={};let k=[0,0];
function abst(st){const occ=Array(36).fill(0),n=[...Array(4)].map(()=>Array(10).fill(0)),nOff=[0,0,0,0],nOn=[0,0,0,0];const sa=[[0,0,0,0],[0,0,0,0]];
  for(const b of st.balls){const ci='RGBY'.indexOf(b.color),key=b.x+','+b.y;
    if(!inShaft(b.x,b.y))left[b.id]=true;
    if(idx[key]!==undefined){occ[idx[key]]=b.locked?5+ci:1+ci;continue;}
    const nk=NK[b.color];if(nk&&nk.cells.includes(key)){if(key===nk.sw)nOn[ci]++;else nOff[ci]++;continue;}
    if(!left[b.id]&&inShaft(b.x,b.y)){sa[b.x-7][5-b.y]=ci+1;continue;}const cl=CM[b.color][key];if(cl===undefined)throw new Error('no class for '+b.color+' '+key);n[ci][cl]++;}
  const ak=sa.map(c=>c.join('')).join('|');if(ARR[ak]===undefined)throw new Error('shaft arrangement outside table '+ak);
  return [...occ,...n.flat(),...nOff,...nOn,k[0],k[1],ARR[ak]].join(' ');}
const states=[abst(st)];let step=0,bad=0,skipped=0;
const resolve=Core.createResolver();
for(const t of Core.parseSolution(sol)){
  const m=Core.applyMove(st,board,resolve(st,t),t.direction,t.choices);if(m.kind!=='ok')throw new Error('replay failed at '+step);
  for(const s of board.switches)if(m.state.switchOn[s.id]!==st.switchOn[s.id])k[s.id==='S1'?0:1]++;
  const a=states[states.length-1],b2=(st=m.state,abst(st));step++;
  if(a===b2){skipped++;console.log(step,'no-op in model',m.record.notation);states.push(b2);continue;}
  const r=cp.spawnSync(bin,['0','20','0','99','chk'],{input:a+'\n'+b2+'\n',encoding:'utf8'}).stdout.trim();
  if(r!=='HIT'){bad++;console.log(step,r,m.record.notation);console.log('  from',a);console.log('  to  ',b2);}
  states.push(b2);}
console.log('moves',step,'model steps missing',bad,'no-ops',skipped);
// heuristic admissibility along the real route: h(state_i) must not exceed the remaining real cost (moves left)
let hbad=0,hmax=0;states.forEach((a,i)=>{const h=+cp.spawnSync(bin,['0','20','0','99','chk','h'],{input:a+'\n',encoding:'utf8'}).stdout.trim();const left=step-i;hmax=Math.max(hmax,h-left);if(h>left){hbad++;console.log('h too big at step',i,'h',h,'moves left',left);}});
console.log('heuristic check: states',states.length,'violations',hbad,'; h at start',+cp.spawnSync(bin,['0','20','0','99','chk','h'],{input:states[0]+'\n',encoding:'utf8'}).stdout.trim(),'of',step);
