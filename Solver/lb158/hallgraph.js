'use strict';
// Sound hall move graph for 15.8: one ball, every other ball treated as a free blocker (any single cell), all gate states of G7/G8,
// all rotating-arrow phases, all four directions. Edges = landing cells (hall) or terminals (wing entry via row/col, nooks) found with engine.js.
const fs=require('fs'),vm=require('vm'),path=require('path');const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const b0=Codec.decodeBoard(e.code,undefined,{});delete b0.solution;
const full=Core.validateBoard(JSON.parse(JSON.stringify(b0)));
const W=full.width,H=full.height,wall=new Set(full.walls.map(w=>w.x+','+w.y));
const cells=[];for(let x=1;x<=W;x++)for(let y=1;y<=H;y++)if(!wall.has(x+','+y))cells.push([x,y]);
const inL=(x,y)=>x>=2&&x<=4&&y<=6,inR=(x,y)=>x>=11&&x<=13&&y<=6;
const COLORS='RGBY';
const inSh=(x,y)=>(x===7||x===8)&&y>=2&&y<=5;
const kindOf=bl=>!bl?'0':(inL(bl[0],bl[1])||inR(bl[0],bl[1]))?'W':inSh(bl[0],bl[1])?'S':'H';
function term(rec,path){ // classify a landing cell
  const {x,y}=rec.to;
  if(inL(x,y)||inR(x,y)){ // entry type: cell before the first wing cell on the path
    let i=path.findIndex(p=>inL(p.x,p.y)||inR(p.x,p.y));const prev=path[i-1]||path[0];
    const side=inL(path[i].x,path[i].y)?'L':'R';
    const kind=prev.y>6?"col":"row";return 'W'+side+kind;}
  return null;}
const out={},out0={}; // color -> Map key "x,y" -> Set of targets
for(const col of COLORS){
  const m=new Map(),m0=new Map();out[col]=m;out0[col]=m0;const other=COLORS[(COLORS.indexOf(col)+1)%4];
  for(const [sx,sy] of cells){
    if(inL(sx,sy)||inR(sx,sy))continue;
    const tgt=new Set(),tgt0={'0':new Set(),H:new Set(),S:new Set(),W:new Set()};m.set(sx+','+sy,tgt);m0.set(sx+','+sy,tgt0);
    const blockers=[null,...cells.filter(([x,y])=>!(x===sx&&y===sy))];
    for(const g7 of [0,1])for(const g8 of [0,1]){
      const base={gateActive:Object.fromEntries(full.gates.map(g=>[g.id,g.active])),teleportActive:Object.fromEntries(full.teleports.map(t=>[t.id,t.active])),switchOn:{},consumedHexIds:[],moves:0,score:0};
      base.gateActive.G7=!!g7;base.gateActive.G8=!!g8;
      for(const bl of blockers){
        const st={...base,balls:[{id:'M',color:col,x:sx,y:sy,locked:false}]};
        if(bl)st.balls.push({id:'X',color:other,x:bl[0],y:bl[1],locked:false});
        for(const d of 'udlr')for(let ph=0;ph<4;ph++){
          const r=Core.applyMoveAtPhase(st,full,'M',d,ph);if(r.kind!=='ok')continue;
          const t=term(r.record,r.path);const tv=t||(r.record.to.x+','+r.record.to.y);tgt.add(tv);tgt0[kindOf(bl)].add(tv);}}}}
}
// wing exits: ball starts inside a wing, leaves through the door; landing hall cells by exit kind
const exits={},exits0={};
for(const col of COLORS){const other=COLORS[(COLORS.indexOf(col)+1)%4];const ex={},ex0={'0':{},H:{},S:{},W:{}};exits[col]=ex;exits0[col]=ex0;
  for(const [sx,sy] of cells){if(!(inL(sx,sy)||inR(sx,sy)))continue;
    const blockers=[null,...cells.filter(([x,y])=>!(x===sx&&y===sy))];
    for(const g7 of [0,1])for(const g8 of [0,1]){
      const base={gateActive:Object.fromEntries(full.gates.map(g=>[g.id,g.active])),teleportActive:Object.fromEntries(full.teleports.map(t=>[t.id,t.active])),switchOn:{},consumedHexIds:[],moves:0,score:0};
      base.gateActive.G7=!!g7;base.gateActive.G8=!!g8;
      for(const bl of blockers){const st={...base,balls:[{id:'M',color:col,x:sx,y:sy,locked:false}]};
        if(bl)st.balls.push({id:'X',color:other,x:bl[0],y:bl[1],locked:false});
        for(const d of 'udlr')for(let ph=0;ph<4;ph++){const r=Core.applyMoveAtPhase(st,full,'M',d,ph);if(r.kind!=='ok')continue;
          const {x,y}=r.record.to;if(inL(x,y)||inR(x,y))continue;
          // last wing cell on the path, then the step out of the wing
          let i=-1;r.path.forEach((p,k)=>{if(inL(p.x,p.y)||inR(p.x,p.y))i=k;});if(i<0||i+1>=r.path.length)continue;
          const w=inL(r.path[i].x,r.path[i].y)?'L':'R',nx=r.path[i+1];const kind=nx.y>6?'N':'S'; // N: up the door column, S: sideways along row 6
          (ex[w+kind]=ex[w+kind]||new Set()).add(x+','+y);{const q=ex0[kindOf(bl)];(q[w+kind]=q[w+kind]||new Set()).add(x+','+y);}}}}}
}
const ser=o=>Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries([...o[c]].map(([k,v])=>[k,[...v]]))]));const ser2=o=>Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries(Object.entries(o[c]).map(([k,v])=>[k,[...v]]))]));
const serK=o=>Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries([...o[c]].map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([kk,vv])=>[kk,[...vv]]))]))]));
const serE=o=>Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries(Object.entries(o[c]).map(([kk,v])=>[kk,Object.fromEntries(Object.entries(v).map(([a,b])=>[a,[...b]]))]))]));
fs.writeFileSync(process.argv[2],JSON.stringify({graphK:serK(out0),exitsK:serE(exits0),graph:Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries([...out[c]].map(([k,v])=>[k,[...v]]))])),exits:Object.fromEntries(COLORS.split('').map(c=>[c,Object.fromEntries(Object.entries(exits[c]).map(([k,v])=>[k,[...v]]))]))}));
console.log('cells',cells.length);
