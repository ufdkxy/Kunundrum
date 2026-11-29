const fs=require('fs'),vm=require('vm'),path=require('path');const repo=require('path').join(__dirname,'..','..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};vm.createContext(ctx);
for(const f of ['engine.js','codec.js','levels.js','catalog.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Collection}=vm.runInContext('({Core,Codec,Collection})',ctx);
const e=Collection.entries.find(x=>x.id==='15.8');const board=Codec.decodeBoard(e.code,undefined,{});delete board.solution;
const full=Core.validateBoard({...board});const s0=Core.createInitialState(full);
// model path: lines "i: cell@x,y=v ... | A.. kXY"
const lines=fs.readFileSync(process.argv[2],'utf8').split('\n').filter(l=>/^\d+:/.test(l));
const model=lines.map(l=>{const [a,b]=l.split('|');const occ={};for(const m of a.replace(/^\d+:/,'').trim().split(/\s+/)){if(!m)continue;const r=m.match(/(\d+)@(\d+),(\d+)=(\d+)/);occ[r[2]+','+r[3]]=+r[4];}const k=b.match(/k(\d)(\d)/);return {occ,k1:+k[1],k2:+k[2]};});
const inReg=(x,y)=>(x>=2&&x<=4&&y>=1&&y<=6)||(x>=11&&x<=13&&y>=1&&y<=6);
const COL={R:1,G:2,B:3,Y:4};
function proj(s){const o={};for(const b of s.balls){if(inReg(b.x,b.y)){const g=full.goals.some(gl=>gl.color===b.color&&gl.x===b.x&&gl.y===b.y);o[b.x+','+b.y]=(b.locked?4:0)+COL[b.color]+(b.locked?1-1:0);}}return o;}
// model occ value: 1-4 colour, 5-8 docked colour (5+c)
const mv=v=>v>=5?v-1:v; // docked 5..8 -> 4+c+... align below
function norm(o){const r={};for(const k in o)r[k]=o[k]>=5?o[k]:o[k];return r;}
function modelOcc(m){const r={};for(const k in m.occ){const v=m.occ[k];r[k]=v>=5?'L'+(v-4):'F'+v;}return r;}
function realOcc(s){const r={};for(const b of s.balls)if(inReg(b.x,b.y))r[b.x+','+b.y]=(b.locked?'L':'F')+COL[b.color];return r;}
const same=(a,b)=>{const ka=Object.keys(a),kb=Object.keys(b);if(ka.length!==kb.length)return false;return ka.every(k=>a[k]===b[k]);};
const key=s=>s.balls.map(b=>b.id+b.x+','+b.y+(b.locked?'L':'')).join(';')+JSON.stringify(s.gateActive)+JSON.stringify(s.switchOn)+s.k;
let layer=[{s:{...s0,k:'00'},p:[],k1:0,k2:0}];
for(let i=1;i<model.length;i++){const m=model[i],mo=modelOcc(m);const seen=new Set(),nxt=[];
 for(const st of layer){for(const b of st.s.balls){if(b.locked)continue;for(const dir of 'udlr')for(let ph=0;ph<4;ph++){
  const r=Core.applyMoveAtPhase(st.s,full,b.id,dir,ph);if(r.kind!=='ok')continue;
  let k1=st.k1,k2=st.k2;if(r.state.switchOn.S1!==st.s.switchOn.S1)k1++;if(r.state.switchOn.S2!==st.s.switchOn.S2)k2++;
  if(k1!==m.k1||k2!==m.k2)continue;
  if(!same(realOcc(r.state),mo))continue;
  const ns={...r.state};const kk=key({...ns,k:k1+','+k2});if(seen.has(kk))continue;seen.add(kk);
  nxt.push({s:ns,p:st.p.concat([b.id+dir+ph+'@'+r.record.to.x+','+r.record.to.y]),k1,k2});if(nxt.length>3e6)break;}}}
 console.log('step',i,'consistent real states',nxt.length);
 if(!nxt.length){console.log('FAIL at step',i,'prev sample',layer[0].p.join(' '));const st=layer[0];console.log(st.s.balls.map(b=>b.id+'@'+b.x+','+b.y+(b.locked?'L':'')).join(' '),JSON.stringify(st.s.switchOn),JSON.stringify(st.s.gateActive));for(const b of st.s.balls){if(b.locked)continue;for(const dir of 'udlr'){const r=Core.applyMoveAtPhase(st.s,full,b.id,dir,0);console.log(b.id,dir,r.kind,r.record?r.record.to.x+','+r.record.to.y:r.message);}}console.log('model occ',JSON.stringify(mo));process.exit(0);}
 layer=nxt;}
console.log('route OK',layer[0].p.join(' '));
