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
let tests=0,bad=0,entered=0;const N=+process.argv[2]||20000;
const starts=[[5,6,'l'],[6,6,'l'],[9,6,'l'],[10,6,'l'],[5,6,'r'],[6,6,'r'],[9,6,'r'],[10,6,'r'],[4,7,'d'],[4,8,'d'],[11,7,'d'],[11,8,'d'],[7,5,'u'],[8,5,'u']];
for(let it=0;it<N;it++){
  const a=rnd(2),b=rnd(2);
  const k=rnd(7);const cellsUsed=new Set();const balls=[];const avail={R:2,G:2,B:2,Y:2};
  for(let j=0;j<k;j++){const i=rnd(36);if(cellsUsed.has(i))continue;const c='RGBY'[rnd(4)];if(!avail[c])continue;cellsUsed.add(i);avail[c]--;balls.push({x:cxs[i],y:cys[i],color:c,cell:i});}
  const sc=starts[rnd(starts.length)];const mc='RGBY'[rnd(4)];if(!avail[mc])continue;avail[mc]--;
  const mover={x:sc[0],y:sc[1],color:mc,mover:true};balls.push(mover);
  const shaft=[[7,2],[7,3],[7,4],[7,5],[8,2],[8,3],[8,4],[8,5]].filter(c=>!(c[0]===sc[0]&&c[1]===sc[1]));let si=0;
  for(const c of 'RGBY')while(avail[c]>0){balls.push({x:shaft[si][0],y:shaft[si][1],color:c});si++;avail[c]--;}
  const bd=JSON.parse(JSON.stringify(b0));bd.balls=balls.map(({x,y,color})=>({x,y,color}));
  let full;try{full=Core.validateBoard({...bd,id:'t',title:'t'});}catch(err){continue;}
  const st=Core.createInitialState(full);
  for(const g of ['G1','G2','G3'])st.gateActive[g]=!!a;for(const g of ['G4','G5','G6'])st.gateActive[g]=!!b;st.gateActive.G7=!b;st.gateActive.G8=!a;
  const closed=Array(36).fill(false);if(a)L3.forEach(i=>closed[i]=true);if(b)R3.forEach(i=>closed[i]=true);if(!b)closed[17]=true;if(!a)closed[35]=true;
  if([...cellsUsed].some(i=>closed[i]))continue;
  const occ=Array(36).fill(0);balls.forEach(bl=>{if(bl.cell!==undefined)occ[bl.cell]=1;});
  const color='RGBY'.indexOf(mc);
  const real=full.balls.find(q=>q.x===sc[0]&&q.y===sc[1]);
  const outs=[];
  if(!closed[17]&&!occ[17]){slide(closed,occ,17,2,true,color,outs);slide(closed,occ,17,1,true,color,outs);}
  if(!closed[35]&&!occ[35]){slide(closed,occ,35,3,true,color,outs);slide(closed,occ,35,1,true,color,outs);}
  for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,real.id,sc[2],ph);if(r.kind!=='ok')continue;
    const to=r.record.to;const ci=idxAt[to.x+','+to.y];if(ci===undefined)continue; // ends in the hall: not an entry
    tests++;entered++;
    if(!outs.some(o=>o.t===0&&o.cell===ci)){bad++;if(bad<=10)console.log('ENTRY MISMATCH',mc,sc.join(','),'ph',ph,'a',a,'b',b,'engine to',to.x,to.y,JSON.stringify(balls.filter(q=>q.cell!==undefined).map(q=>q.color+q.x+','+q.y)));}}
}
console.log('real entries into a wing tested',entered,'mismatches',bad);
