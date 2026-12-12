'use strict';
// Unseeded generator benchmark. Run after make -C Solver:
//   node Solver/tests/generator.js [count=30] [seconds=4.5] [minMoves=12] [minDensity=2]
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const assert = require('node:assert/strict'), {spawnSync} = require('node:child_process');
const root = path.join(__dirname, '..'), repo = path.join(root, '..');
const ctx = {TextEncoder, TextDecoder, Uint8Array, URL, URLSearchParams, atob, btoa, window:{}, setTimeout};
vm.createContext(ctx);
for (const f of ['engine.js','codec.js','generator.js']) vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx,{filename:f});
const {Core,Codec,Generator} = vm.runInContext('({Core,Codec,Generator})',ctx);
const count = Number(process.argv[2] || 30), seconds = Number(process.argv[3] || 4.5), target = Number(process.argv[4] || 12), minDensity = Number(process.argv[5] || 2);
assert(Number.isInteger(count) && count > 0 && seconds > 0 && Number.isInteger(target) && target > 0 && minDensity >= 0);
const exe = path.join(root,'kunsolve');
assert(fs.existsSync(exe), 'Build the native solver first: make -C Solver');
(async () => {
  const rows = [];
  for (let i=0;i<count;i++) {
    const start=Date.now(); let solves=0, inconclusive=0, groupCalls=0;
    const r=await Generator.generate({seconds,minMoves:target,minDensity,solve:async(code,options)=>{
      solves++;
      if (!options.noGroups) groupCalls++;
      const p=spawnSync(exe,[code,'--json','--quiet','--algorithm','auto','--threads','1','--max-memory','1000',...(options.noGroups?['--no-groups']:[]),...(options.difficulty?['--difficulty']:[]),'--seconds',String(options.seconds)],{encoding:'utf8',timeout:Math.ceil(1000*options.seconds)+500});
      if(p.error){if(p.error.code==='ETIMEDOUT'){inconclusive++;return null;}throw p.error;}
      if(!p.stdout) throw Error(p.stderr || 'Empty solver output');
      const q=JSON.parse(p.stdout); if(q.status!=='OPTIMAL') inconclusive++; return q;
    }});
    const elapsed=(Date.now()-start)/1000, row={trial:i+1,moves:r?.moves??null,elapsed,solves,inconclusive,groupCalls,metrics:r?.metrics??null,groupsOptimal:r?.groupsOptimal??false,short:!!r?.short,wallStyle:r?.wallStyle??null,tried:r?.tried??0,kinds:r?.board?Array.from(Generator.kindsOf(r.board)):[]};
    if(r?.board){
      const b=Core.validateBoard(r.board), tokens=Core.parseSolution(r.route), resolve=Core.createResolver(); let state=Core.createInitialState(b);
      assert.equal(tokens.length,r.moves); assert.equal(r.board.optimal,true);
      for(const t of tokens){const m=Core.applyMove(state,b,resolve(state,t),t.direction,t.choices);assert.equal(m.kind,'ok');state=m.state;}
      assert(Core.isComplete(state));
      row.code=Codec.encodeBoard(b);
      row.groups=tokens.at(-1)?.group??0;
      assert(groupCalls>0,'group optimization must be enabled');
      assert(Number.isFinite(r.metrics.density));
      assert.equal(r.metrics.groups,row.groups);
    }
    rows.push(row); console.log(JSON.stringify(row));
  }
  const solved=rows.filter(r=>r.moves!==null), mean=(a)=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
  console.log(JSON.stringify({count,target,minDensity,meanDensity:mean(solved.map(r=>r.metrics.density)),exactDensityCount:solved.filter(r=>r.metrics.exact).length,minGroupsCount:solved.filter(r=>r.groupsOptimal).length,atTarget:solved.filter(r=>!r.short).length,short:solved.filter(r=>r.short).length,failed:count-solved.length,meanOpt:mean(solved.map(r=>r.moves)),lengthCounts:Object.fromEntries([...new Set(solved.map(r=>r.moves))].sort((a,b)=>a-b).map(m=>[m,solved.filter(r=>r.moves===m).length])),meanSeconds:mean(rows.map(r=>r.elapsed)),maxSeconds:Math.max(...rows.map(r=>r.elapsed)),wallStyles:Object.fromEntries(['clumps','rooms'].map(k=>[k,{draws:rows.filter(r=>r.wallStyle===k).length,atTarget:solved.filter(r=>r.wallStyle===k&&!r.short).length,meanOpt:mean(solved.filter(r=>r.wallStyle===k).map(r=>r.moves)),meanSeconds:mean(rows.filter(r=>r.wallStyle===k).map(r=>r.elapsed))}])),totalSolves:rows.reduce((n,r)=>n+r.solves,0),inconclusive:rows.reduce((n,r)=>n+r.inconclusive,0),mechanics:Object.fromEntries(['arrows','teleports','tunnels','gates'].map(k=>[k,solved.filter(r=>r.kinds.includes(k)).length]))}));
})().catch(e=>{console.error(e);process.exitCode=1;});
