'use strict';
// Validate the two-wing model's region moves (slide() in two.cpp/two*.cpp) against engine.js: model outcomes must be a superset of real ones.
const fs=require('fs'),vm=require('vm'),path=require('path');
const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const b0=Codec.decodeBoard(e.code,undefined,{});delete b0.solution;
const cxs=[],cys=[],idxAt={};
for(let i=0;i<18;i++){let x,y;if(i<15){x=2+Math.floor(i/5);y=1+i%5;}else{x=2+(i-15);y=6;}cxs[i]=x;cys[i]=y;cxs[i+18]=15-x;cys[i+18]=y;}
for(let i=0;i<36;i++)idxAt[cxs[i]+','+cys[i]]=i;
const DX=[0,0,-1,1],DY=[1,-1,0,0];
const goalL=[0,13,10,3],goalR=[18,31,28,21],L3=[2,7,12],R3=[20,25,30];
function slide(closed,occ,cur,hd,moved,color,out){
  for(;;){const x=cxs[cur]+DX[hd],y=cys[cur]+DY[hd];const j=idxAt[x+','+y];
    if(j!==undefined){if(closed[j]||occ[j])break;
      if(j===9||j===27){const p=j===9?27:9;if(occ[p]){cur=j;moved=true;break;}cur=p;moved=true;continue;}
      cur=j;moved=true;continue;}
    else{
      if(cur===17&&hd===3){out.push({t:1});if(color===1)out.push({t:4});
        if(!closed[35]&&!occ[35])slide(closed,occ,35,3,true,color,out);
        slide(closed,occ,17,2,true,color,out);return;}
      if(cur===17&&hd===0){out.push({t:2});return;}
      if(cur===35&&hd===2){out.push({t:1});if(color===3)out.push({t:5});
        if(!closed[17]&&!occ[17])slide(closed,occ,17,2,true,color,out);
        slide(closed,occ,35,3,true,color,out);return;}
      if(cur===35&&hd===0){out.push({t:3});return;}
      break;}}
  if(moved)out.push({t:0,cell:cur});}
const rnd=n=>Math.floor(Math.random()*n);
const hd2=['u','d','l','r'];
let tests=0,bad=0;const N=+process.argv[2]||20000;
for(let it=0;it<N;it++){
  const a=rnd(2),b=rnd(2);
  const k=1+rnd(7);const cellsUsed=new Set();const balls=[];const avail={R:2,G:2,B:2,Y:2};
  for(let j=0;j<k;j++){const i=rnd(36);if(cellsUsed.has(i))continue;const c='RGBY'[rnd(4)];if(!avail[c])continue;cellsUsed.add(i);avail[c]--;balls.push({x:cxs[i],y:cys[i],color:c,cell:i});}
  const shaft=[[7,2],[7,3],[7,4],[7,5],[8,2],[8,3],[8,4],[8,5]];let si=0;
  for(const c of 'RGBY')while(avail[c]>0){balls.push({x:shaft[si][0],y:shaft[si][1],color:c});si++;avail[c]--;}
  const bd=JSON.parse(JSON.stringify(b0));bd.balls=balls.map(({x,y,color})=>({x,y,color}));
  let full;try{full=Core.validateBoard({...bd,id:'t',title:'t'});}catch(err){continue;}
  const st=Core.createInitialState(full);
  for(const g of ['G1','G2','G3'])st.gateActive[g]=!!a;for(const g of ['G4','G5','G6'])st.gateActive[g]=!!b;st.gateActive.G7=!b;st.gateActive.G8=!a;
  const closed=Array(36).fill(false);if(a)L3.forEach(i=>closed[i]=true);if(b)R3.forEach(i=>closed[i]=true);if(!b)closed[17]=true;if(!a)closed[35]=true;
  const occ=Array(36).fill(0);balls.forEach(bl=>{if(bl.cell!==undefined)occ[bl.cell]=1;});
  // gate-blocked states: engine forbids gate closing under balls only on press; here we only need states the model could be in, skip those with a ball on a closed gate
  if([...cellsUsed].some(i=>closed[i]))continue;
  const regionBalls=balls.filter(bl=>bl.cell!==undefined).map(bl=>({bl,id:full.balls.find(q=>q.x===bl.x&&q.y===bl.y).id}));
  for(const {bl,id} of regionBalls){const real=st.balls.find(q=>q.id===id);if(real.locked)continue;
    const color='RGBY'.indexOf(bl.color);
    for(let hd=0;hd<4;hd++){const occ2=occ.slice();occ2[bl.cell]=0;const outs=[];slide(closed,occ2,bl.cell,hd,false,color,outs);
      for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,id,hd2[hd],ph);if(r.kind!=='ok')continue;tests++;
        const to=r.record.to;const ci=idxAt[to.x+','+to.y];let ok=false;
        for(const o of outs){if(ci!==undefined&&o.t===0&&o.cell===ci)ok=true;if(ci===undefined&&o.t!==0)ok=true;}
        if(!ok){bad++;if(bad<=10)console.log('MISMATCH',bl.color,cxs[bl.cell],cys[bl.cell],hd2[hd],'ph',ph,'a',a,'b',b,'engine to',to.x,to.y,'model',JSON.stringify(outs),JSON.stringify(balls.filter(q=>q.cell!==undefined).map(q=>q.color+q.x+','+q.y)));}}
      // model says a move exists but engine says blocked?
      if(outs.some(o=>o.t===0&&o.cell===bl.cell))continue;
    }}
}
console.log('tests',tests,'mismatches',bad);
