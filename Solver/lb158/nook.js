'use strict';
// Nook mechanics vs engine: a single G (or Y) ball moves alone from the top of its shaft column; others parked.
// Reports min real moves to reach k presses of its switch, and to get back out to the hall afterwards.
// Model (two*.cpp): enter 1, first press 1, each further press 2 (leave+press), exit 1.
const fs=require('fs'),vm=require('vm'),path=require('path');
const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const b0=Codec.decodeBoard(e.code,undefined,{});delete b0.solution;
for(const [col,sw,sx,sy,start] of [['G','S1',1,10,[7,5]],['Y','S2',14,10,[8,5]]]){
  const b=JSON.parse(JSON.stringify(b0));
  // parked: all other balls stay in the shaft below (cells (7,2..4),(8,2..5) minus start), mover at the top
  const park=[[7,2],[7,3],[7,4],[8,2],[8,3],[8,4],[8,5],[7,5]].filter(c=>!(c[0]===start[0]&&c[1]===start[1]));
  const cols=[];const avail={R:2,G:2,B:2,Y:2};avail[col]--;
  const balls=[{x:start[0],y:start[1],color:col}];
  let i=0;for(const c of 'RGBY')while(avail[c]>0){balls.push({x:park[i][0],y:park[i][1],color:c});i++;avail[c]--;}
  b.balls=balls;const full=Core.validateBoard({...b,id:'t',title:'t'});
  const mover=full.balls.find(q=>q.x===start[0]&&q.y===start[1]).id;
  const s0=Core.createInitialState(full);
  const key=(s)=>{const m=s.balls.find(q=>q.id===mover);return m.x+','+m.y+JSON.stringify(s.switchOn)+JSON.stringify(s.gateActive);};
  let layer=[{s:s0,k:0}];const seen=new Set([key(s0)+'0']);const best={};const exitBest={};
  const nook=(x,y)=>(sw==='S1'?(x<=3&&y>=9):(x>=12&&y>=9));
  for(let d=1;d<=14;d++){const nxt=[];
    for(const st of layer)for(const dir of 'udlr')for(let ph=0;ph<4;ph++){
      const r=Core.applyMoveAtPhase(st.s,full,mover,dir,ph);if(r.kind!=='ok')continue;
      let k=st.k;if(r.state.switchOn[sw]!==st.s.switchOn[sw])k++;if(k>5)continue;
      const kk=key(r.state)+k;if(seen.has(kk))continue;seen.add(kk);
      const m=r.state.balls.find(q=>q.id===mover);
      if(k>0&&best[k]===undefined)best[k]=d;
      if(k>0&&!nook(m.x,m.y)&&exitBest[k]===undefined)exitBest[k]=d;
      nxt.push({s:r.state,k});}
    layer=nxt;}
  console.log(col,sw,'min moves to k presses:',JSON.stringify(best),'| min moves until back outside the nook with k presses done:',JSON.stringify(exitBest),'| model: presses',[1,2,3,4].map(k=>2*k).join(','),' exit +1 =',[1,2,3,4].map(k=>2*k+1).join(','));
}
