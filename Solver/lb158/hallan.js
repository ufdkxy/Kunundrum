const fs=require('fs');const g=JSON.parse(fs.readFileSync(process.argv[2]));
const T=['WLrow','WLcol','WRrow','WRcol'];
const all=new Set();for(const c in g)for(const k in g[c])for(const t of g[c][k])if(/^W/.test(t))all.add(t);console.log('terminal types',[...all].join(' '));
for(const col of 'RGBY'){
  const G=g[col],vec={};
  // dist to each type
  const dist={};for(const t of T){const d={};const q=[];for(const k in G)if(G[k].includes(t)){d[k]=1;q.push(k);}
    // reverse BFS: need predecessors
    const pred={};for(const k in G)for(const n of G[k])if(G[n]!==undefined)(pred[n]=pred[n]||[]).push(k);
    for(let i=0;i<q.length;i++){const k=q[i];for(const p of pred[k]||[])if(d[p]===undefined){d[p]=d[k]+1;q.push(p);}}dist[t]=d;}
  const rows={};for(const k in G){const v=T.map(t=>dist[t][k]??99).join(',');(rows[v]=rows[v]||[]).push(k);}
  console.log('== '+col+' vectors (WLrow,WLcol,WRrow,WRcol -> cells)');
  for(const v of Object.keys(rows).sort())console.log(v.padEnd(10),rows[v].length>12?rows[v].slice(0,12).join(' ')+' +'+(rows[v].length-12):rows[v].join(' '));
  if(col==='R'){console.log('shaft',['7,2','7,3','7,4','7,5','8,2','8,3','8,4','8,5'].map(k=>k+':'+T.map(t=>dist[t][k]??99).join(',')).join(' | '));}
}
