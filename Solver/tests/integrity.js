'use strict';
// Regression fixtures for K4 import integrity and native/JS validation parity.
// Run from any directory: node Solver/tests/integrity.js
// Rebuild the native binary with `make` in Solver/ to run the native checks (v0.29+).
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const {spawnSync}=require('child_process');
const root=path.join(__dirname,'..','..'),solver=path.join(__dirname,'..');
const ctx={TextEncoder,TextDecoder,Uint8Array,URL,URLSearchParams,atob,btoa,window:{}};
vm.createContext(ctx);
for(const file of ['engine.js','codec.js','levels.js'])
  vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx,{filename:file});
const {Core,Codec}=vm.runInContext('({Core,Codec})',ctx);

// JSON import must not inherit the compact 1,000-character K4 limit.
const large={width:15,height:15,balls:[{x:1,y:10,color:'R'}],goals:[{x:15,y:15,color:'R'}],
  walls:Array.from({length:80},(_,i)=>({x:i%15+1,y:Math.floor(i/15)+1}))};
const json=JSON.stringify(large);
assert(json.length>1000);
assert.equal(Codec.decodeBoard(json).walls.length,80);

// K4 switch assignments are in lexicographic (y, x) order, not teleport ID order.
// The original T1 is the right-hand endpoint, so after canonical decoding it is T2.
const reverselyNamed={width:5,height:3,balls:[{color:'R',x:1,y:1}],goals:[{color:'R',x:5,y:1}],
  switches:[{id:'S1',x:1,y:2,controls:['T1']}],
  teleports:[{id:'T2',x:2,y:2,color:'R',active:true},{id:'T1',x:4,y:2,color:'R',active:true}]};
const encoded=Codec.encodeBoard(reverselyNamed),round=Codec.decodeBoard(encoded);
assert.equal(round.teleports[0].x,2);
assert.equal(round.teleports[1].x,4);
assert.deepEqual(Array.from(round.switches[0].controls),['T2']);
assert.equal(Codec.encodeBoard(round),encoded);

// A caller without a problems array must receive an exception, never a defective board.
// A repair-mode caller still receives the invalid board and diagnostic messages.
const badCodes=[
  ['duplicate ball', 'K4.3401pa6a2020F0F'],
  ['ball in fixed wall', 'K4.3401pa6a20109'],
  ['ball in active gate', 'K4.410u1to01108'],
  ['unpaired universal teleport', 'K4.3101Do0100'],
  ['tunnel opening in wall', 'K4.3201ao1g110100'],
];
for(const [name,code] of badCodes){
  assert.throws(()=>Codec.decodeBoard(code),/invalid K4 board code/i,name);
  const problems=[];
  Codec.decodeBoard(code,problems);
  assert(problems.length>0,name+' must generate validation problems');
}

const catalog=vm.runInContext('window.KUNUNDRUM_LEVEL_CODES',ctx).trim().split(/\r?\n/);
let replayed=0;
for(const line of catalog){
  const m=/^(\d+\.\d+) = (K4\.[A-Za-z0-9]+)$/.exec(line);if(!m)continue;
  const extra={},board=Codec.decodeBoard(m[2],undefined,extra);
  const code=Codec.encodeBoard(board),info={},text=Codec.decodeRouteCode(board,extra.route,info);
  assert.equal(code+Codec.encodeRoute(board,text,info.optimal),m[2],m[1]+' canonical route');
  let state=Core.createInitialState(board);const resolve=Core.createResolver();
  for(const token of Core.parseSolution(text)){
    const outcome=Core.applyMove(state,board,resolve(state,token),token.direction,token.choices);
    assert.equal(outcome.kind,'ok',m[1]+' route is legal');state=outcome.state;
  }
  assert(Core.isComplete(state),m[1]+' finishes');
  replayed++;
}
assert.equal(replayed,300);
console.log('PASS JSON import, teleport ordering, K4 rejection, and '+replayed+' catalog replay/round trips');

// Native validation tests require a locally rebuilt source binary, not the tracked older executable.
const binary=path.join(solver,'kunsolve');
if(!fs.existsSync(binary)){console.log('SKIP native validation (run make in Solver/ first)');process.exit(0);}
const ver=spawnSync(binary,['--version'],{encoding:'utf8'});
if(ver.status!==0||!/v0\.(?:29|[3-9]\d)/.test(ver.stdout)){
  console.log('SKIP native validation (build solver.cpp v0.29 or newer with make first)');
  process.exit(0);
}
for(const [name,code] of badCodes){
  const result=spawnSync(binary,[code,'--quiet','--json'],{encoding:'utf8'});
  assert.equal(result.status,1,name+': native parser must reject board');
  const answer=JSON.parse(result.stdout);
  assert(answer.error,name+': error message missing');
}
const nativeGood=spawnSync(binary,[encoded,'--quiet','--json','--max-depth','3'],{encoding:'utf8'});
assert.notEqual(nativeGood.status,1,'native parser must accept valid reversed-ID teleport code');
console.log('PASS native K4 invalid-input fixtures');
