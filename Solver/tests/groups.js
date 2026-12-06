'use strict';
// Minimum-group routes (solver v0.28): among the routes of the optimal length the solver prints one with the fewest groups.
// Checks the group count against the solution text, the known minima, the agreement of forward and bidirectional search (two independent ways of building
// the optimal-route graph) and the exact self-check (KUN_VERIFY_GROUPS=1: cost-to-go for every (state, last mover) pair without the mask shortcut).
const assert=require('assert'),path=require('path');const {spawnSync}=require('child_process');
const root=path.join(__dirname,'..'),repo=path.join(root,'..');
function run(id,algo,extra=[]){
 const p=spawnSync(path.join(root,'kunsolve'),['--level',id,'--catalog',path.join(repo,'levels.js'),'--algorithm',algo,'--quiet','--seconds','30','--max-states','20000000',...extra],{cwd:root,encoding:'utf8',timeout:60000,env:{...process.env,KUN_VERIFY_GROUPS:'1'}});
 assert.strictEqual(p.status,0,id+' '+algo+': '+p.stdout+p.stderr);
 const moves=+/^Moves: (\d+)/m.exec(p.stdout)[1],groups=+/^Groups: (\d+)/m.exec(p.stdout)[1],sol=/^Solution: (.*)$/m.exec(p.stdout)[1];
 assert.strictEqual((sol.match(/[A-Z]/g)||[]).length,groups,id+': Groups line vs solution text');
 return {moves,groups};
}
const known={'8.1':[18,11],'7.6':[20,10],'6.6':[18,8],'3.1':[17,12],'7.4':[27,19],'2.1':[9,3],'5.5':[15,8],'6.8':[16,9]};
const forwardToo=new Set(['3.1','7.4','2.1','5.5','6.8']); // levels the plain forward search finishes within the limits
for(const [id,[moves,groups]] of Object.entries(known)){
 const b=run(id,'bidirectional');assert.deepStrictEqual(b,{moves,groups},id+' bidirectional');
 if(forwardToo.has(id))assert.deepStrictEqual(run(id,'forward'),{moves,groups},id+' forward');
 const plain=run(id,'bidirectional',['--no-groups']);assert.strictEqual(plain.moves,moves);assert.ok(plain.groups>=groups,id+': plain route cannot beat the minimum');
 const capped=run(id,'bidirectional',['--group-cap','2']);assert.strictEqual(capped.groups,plain.groups,id+': a cap that is exceeded falls back to the plain route');
 console.log(id,'moves',moves,'min groups',groups,'(plain route',plain.groups+')');
}
console.log('PASS minimum-group routes');
