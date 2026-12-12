'use strict';
// Exact density regression: both search directions must agree with the research fixtures.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),repo=path.join(root,'..');
const {Core,Codec,Generator}=new Function(['engine.js','codec.js','generator.js'].map(f=>fs.readFileSync(path.join(repo,f),'utf8')).join('\n')+'\nreturn {Core,Codec,Generator};')();
const cases=[
 ['K4.a61ar3e1B2n1kpb5oq11B3b10e1041i1n1Z2W1xmvk7r7nx2CI',13,7,2.224991,7],
 ['K4.a61b1a1c1bB7ra1faqD1a3apaoa1a1a1a1cz2a504282q2V3F8DUJN3Q8iEPGBSxEnTLR75',28,7,1.210150,24]
];
function run(code,algorithm,flags=[]){const p=spawnSync(path.join(root,'kunsolve'),[code,'--json','--quiet','--threads','1','--algorithm',algorithm,'--seconds','10','--max-states','5000000',...flags],{encoding:'utf8',timeout:12000});assert.equal(p.status,0,p.stderr+p.stdout);return JSON.parse(p.stdout);}
for(const [code,moves,groups,density,relaxed] of cases){
 const extra={},info={},b=Codec.decodeBoard(code,undefined,extra),saved=Codec.decodeRouteCode(b,extra.route,info);
 assert.equal(info.optimal,true);assert.equal(Core.parseSolution(saved).length,moves);
 for(const algo of ['forward','bidirectional']){
  const r=run(code,algo,['--difficulty']);assert.equal(r.status,'OPTIMAL');assert.equal(r.moves,moves);assert.equal(r.groups,groups);assert.equal(r.groupsOptimal,true);assert(Math.abs(r.decisionDensity-density)<1e-5,algo+' density '+r.decisionDensity);
  const m=Generator.difficulty(b,r.solution,r.decisionDensity);assert.equal(m.relaxed,relaxed);assert.equal(m.exact,true);assert.equal(m.groups,groups);
 }
 const p=run(code,'bidirectional',['--difficulty','--no-groups']);assert.equal(p.moves,moves);assert.equal(p.decisionDensity,null);assert.equal(p.groupsOptimal,false);
 const c=run(code,'bidirectional',['--difficulty','--group-cap','2']);assert.equal(c.moves,moves);assert.equal(c.decisionDensity,null);assert.equal(c.groupsOptimal,false);
 const estimate=Generator.difficulty(b,saved);assert.equal(estimate.exact,false);assert.equal(estimate.relaxed,relaxed);
 console.log(moves,'moves,',groups,'groups, density',density,'estimate',estimate.density.toFixed(3));
}
console.log('PASS exact decision density, compatibility estimate and group cap');
