// Kunundrum native exact solver. C++17; no dependencies. K4 board codes.
#include <algorithm>
#include <cmath>
#include <array>
#include <chrono>
#include <climits>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <iostream>
#include <limits>
#include <map>
#include <memory>
#include <cstring>
#include <climits>
#include <numeric>
#include <deque>
#include <queue>
#include <random>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include <sstream>
#include <cstdio>
#ifndef __EMSCRIPTEN__ // the WebAssembly build stays single-threaded
#include <atomic>
#include <thread>
#include <mutex>
#include <filesystem>
#define KUN_THREADS 1
#endif
using namespace std;
using Byte=uint8_t;
static constexpr int MAX_CELLS=1024;
static const string DIR="udlr", COLORS="RGBY*";
int colorIndex(char c){auto n=COLORS.find(c);if(n==string::npos)throw runtime_error("invalid color");return (int)n;}
int dx[4]={0,0,-1,1},dy[4]={1,-1,0,0};
string trim(string s){auto a=s.find_first_not_of(" \t\r\n"),b=s.find_last_not_of(" \t\r\n");return a==string::npos?"":s.substr(a,b-a+1);}
struct Ball{int p,color,ordinal;string name;};
struct Gate{int p;string id;bool active;};
struct Switch{int p;string id;bool on;vector<string> controls;};
struct Teleport{int p,color;string id;bool active;}; // one endpoint; partners are derived from colors (see teleExit)
struct Hex{int p,value;string id;};
struct Arrow{int p,dir;bool rotating;int type=0;}; // type: 0 clockwise, 1 counterclockwise, 2 flip (rotating arrows only)
struct Tunnel{int pa,sa,pb,sb;}; // two openings: cell and side (0..3 = u,d,l,r)
struct Board{
 int w=0,h=0;int wallColor=-1;vector<Ball> balls;vector<int> wall,goals;vector<Gate> gates;vector<Switch> switches;vector<Teleport> teleports;vector<Hex> hexes;vector<Arrow> arrows;vector<Tunnel> tunnels;
 array<int,MAX_CELLS> fixed,arrowAt,gateAt,switchAt,teleAt,hexAt,goalColor;vector<vector<int>> groupGates,switchGroups,switchTele;vector<array<int,4>> teleExit; // teleExit[endpoint][ball color]: endpoint index the ball is sent to, -1 = none (the ball stops on the entrance)
  // groupGates: gates controlled by exactly the same switches (they always toggle together)
 template<class S> void fireSwitch(int sw,S&s)const{ // all-or-nothing: one blocked closing gate freezes the whole switch
  for(int g:switchGroups[sw])for(int j:groupGates[g])if(!s.gate[j])for(auto ball:s.p)if(ball==gates[j].p)return;
  s.sw[sw]^=1;for(int g:switchGroups[sw])for(int j:groupGates[g])s.gate[j]^=1;for(int t:switchTele[sw])s.tele[t]^=1;}
 template<class S> void undoSwitch(int sw,S&s,const S&post)const{ // reverse of fireSwitch; blocked is judged on the post-move occupancy
  for(int g:switchGroups[sw])for(int j:groupGates[g])for(auto ball:post.p)if(ball==gates[j].p)return;
  s.sw[sw]^=1;for(int g:switchGroups[sw])for(int j:groupGates[g])s.gate[j]^=1;for(int t:switchTele[sw])s.tele[t]^=1;}
 vector<uint8_t> gateInit,teleInit,switchInit;int n=0;bool staticReverse=false;int initialScore=0;
 // hop[cell*4+heading] = partner cell*4 + heading after the tunnel (or -1); hopFrom is the inverse (at most one source per entry).
 array<int,MAX_CELLS*4> hop,hopFrom;vector<array<uint8_t,4>> phaseDir;int nPhases=1; // phaseDir[arrow][phase]: heading the arrow shows at clock phase 0..3
 static int cwIndex(int d){static const int t[4]={0,2,3,1};return t[d];} // u,d,l,r -> position in the clockwise cycle u,r,d,l
 static int cwDir(int i){static const int t[4]={0,3,1,2};return t[i&3];}
 int arrowDir(int ai,int phase)const{return phaseDir[ai][phase];}
 int at(int x,int y)const{return y*w+x;}bool inside(int x,int y)const{return x>=0&&x<w&&y>=0&&y<h;}
 void initialize(){
  if(w<1||h<1||w*h>MAX_CELLS||balls.empty()||balls.size()>128)throw runtime_error("unsupported board dimensions or ball count");
  n=balls.size();fixed.fill(0);arrowAt.fill(-1);gateAt.fill(-1);switchAt.fill(-1);teleAt.fill(-1);hexAt.fill(-1);goalColor.fill(-1);
  for(int p:wall){if(p<0||p>=w*h)throw runtime_error("bad wall");fixed[p]=1;}
  for(int g:goals){int p=g%MAX_CELLS,c=g/MAX_CELLS;goalColor[p]=c;}
  for(int i=0;i<(int)arrows.size();i++)arrowAt[arrows[i].p]=i;
  phaseDir.assign(arrows.size(),{});bool p4=false,p2=false;
  for(int i=0;i<(int)arrows.size();i++){const Arrow&a=arrows[i];for(int ph=0;ph<4;ph++){int d=a.dir;if(a.rotating){if(a.type==2)d=ph&1?(a.dir^1):a.dir;else d=cwDir(cwIndex(a.dir)+(a.type==0?ph:4-ph));}phaseDir[i][ph]=(uint8_t)d;}if(a.rotating){if(a.type==2)p2=true;else p4=true;}}
  nPhases=p4?4:(p2?2:1);
  hop.fill(-1);hopFrom.fill(-1);
  for(const Tunnel&t:tunnels){
   if(t.pa<0||t.pb<0||t.pa>=w*h||t.pb>=w*h||t.sa<0||t.sa>3||t.sb<0||t.sb>3)throw runtime_error("invalid tunnel");
   int ka=t.pa*4+t.sa,kb=t.pb*4+t.sb;if(ka==kb||hop[ka]>=0||hop[kb]>=0||fixed[t.pa]||fixed[t.pb])throw runtime_error("invalid tunnel openings");
   hop[ka]=t.pb*4+(t.sb^1);hop[kb]=t.pa*4+(t.sa^1);hopFrom[hop[ka]]=ka;hopFrom[hop[kb]]=kb;
  }
  for(int i=0;i<(int)gates.size();i++)gateAt[gates[i].p]=i;
  for(int i=0;i<(int)switches.size();i++)switchAt[switches[i].p]=i;
  for(int i=0;i<(int)hexes.size();i++)hexAt[hexes[i].p]=i;
  for(int i=0;i<(int)teleports.size();i++)teleAt[teleports[i].p]=i;
  { // Teleport pairing from colors alone: same-color endpoints pair up, two universals (4) pair with each other, a lone universal is a hub paired with the single endpoint of each other color.
   int cnt[5]={0,0,0,0,0};for(auto&t:teleports)cnt[t.color]++;
   for(int c=0;c<4;c++)if(cnt[c]>2||(cnt[c]==1&&cnt[4]!=1))throw runtime_error("invalid teleport pairing");
   if(cnt[4]>2)throw runtime_error("invalid teleport pairing");
   if(cnt[4]==1&&count_if(cnt,cnt+4,[](int n){return n==1;})==0)throw runtime_error("invalid teleport pairing: a lone universal needs a single colored endpoint");
   int T=teleports.size();teleExit.assign(T,array<int,4>{-1,-1,-1,-1});
   for(int i=0;i<T;i++)for(int bc=0;bc<4;bc++){
    int mate=-1,mc=0,uni=-1,uc=0,spoke=-1,sc=0;
    for(int j=0;j<T;j++){if(j==i)continue;if(teleports[j].color==teleports[i].color&&teleports[i].color!=4){mate=j;mc++;}if(teleports[j].color==4){uni=j;uc++;}}
    for(int j=0;j<T;j++)if(teleports[j].color==bc){spoke=j;sc++;}
    int ex=-1;
    if(teleports[i].color!=4)ex=mc==1?mate:(uc==1?uni:-1);
    else ex=uc==1?uni:(sc==1?spoke:-1);
    teleExit[i][bc]=ex;
   }
  }
  unordered_map<string,int> gateIdx,teleids;for(int i=0;i<(int)gates.size();i++)gateIdx[gates[i].id]=i;
  for(int i=0;i<(int)teleports.size();i++)teleids[teleports[i].id]=i;
  // Gates controlled by exactly the same set of switches always toggle together (a blocked switch freezes its whole list), so each such set is one "group".
  vector<vector<int>> signature(gates.size());
  for(int si=0;si<(int)switches.size();si++)for(auto&id:switches[si].controls){
   auto g=gateIdx.find(id);if(g!=gateIdx.end()){if(teleids.count(id))throw runtime_error("gate and teleport share an ID");if(signature[g->second].empty()||signature[g->second].back()!=si)signature[g->second].push_back(si);}
   else if(!teleids.count(id))throw runtime_error("switch controls unknown gate or teleport ID");}
  map<vector<int>,int> groupOf;vector<int> gateGroup(gates.size());
  for(int i=0;i<(int)gates.size();i++){auto it=groupOf.find(signature[i]);if(it==groupOf.end()){it=groupOf.emplace(signature[i],(int)groupOf.size()).first;groupGates.emplace_back();}gateGroup[i]=it->second;groupGates[it->second].push_back(i);}
  for(const auto &s:switches){vector<int> gs,ts;for(auto&id:s.controls){auto g=gateIdx.find(id);if(g!=gateIdx.end()){int grp=gateGroup[g->second];if(find(gs.begin(),gs.end(),grp)==gs.end())gs.push_back(grp);}else{int t=teleids[id];if(find(ts.begin(),ts.end(),t)==ts.end())ts.push_back(t);}}switchGroups.push_back(gs);switchTele.push_back(ts);}
  for(auto g:gates)gateInit.push_back(g.active);
  for(auto t:teleports)teleInit.push_back(t.active);
  for(auto s:switches)switchInit.push_back(s.on);
  staticReverse=hexes.empty();
 }
};
struct State{vector<uint16_t> p;vector<Byte> gate,tele,sw,hex;};
State initial(const Board&b){State s;for(const auto& x:b.balls)s.p.push_back(x.p);s.gate=b.gateInit;s.tele=b.teleInit;s.sw=b.switchInit;s.hex.assign(b.hexes.size(),0);return s;}
struct Move{uint16_t source=0;uint8_t color=0,dir=0,phase=0;}; // phase: arrow clock phase 0..3 chosen before the move
struct Transition{State s;Move m;};
// ---- Compact state storage (SOLVER-012) ----
// A search state is packed into a fixed-size byte string: per color the sorted ball cells (balls of one color are interchangeable),
// one bit per switch-controlled gate group (all gates of a group always flip together, so the first gate determines the rest) and per
// switch-controlled teleport, and one bit per hexagon (consumed). Everything else is constant during a search, and the switch's
// visual on/off flag and the score are deliberately not part of the key: for one position and one set of consumed hexes the score only
// grows with the move count, so breadth-first order reaches every such state with the fewest moves first.
struct Packer{
 const Board* b=nullptr;int K=0,posBits=1;vector<int> groups,teles;vector<uint8_t> gateRel;State base;
 void init(const Board&bd){
  b=&bd;while((1<<posBits)<bd.w*bd.h)posBits++;
  for(int g=0;g<(int)bd.groupGates.size();g++){bool c=false;for(const auto&gs:bd.switchGroups)if(find(gs.begin(),gs.end(),g)!=gs.end())c=true;if(c)groups.push_back(g);}
  for(int t=0;t<(int)bd.teleports.size();t++){bool c=false;for(const auto&ts:bd.switchTele)if(find(ts.begin(),ts.end(),t)!=ts.end())c=true;if(c)teles.push_back(t);}
  gateRel.assign(bd.gates.size(),0);for(const auto&gg:bd.groupGates)for(int j:gg)gateRel[j]=bd.gateInit[j]^bd.gateInit[gg[0]];
  int bits=bd.n*posBits+(int)groups.size()+(int)teles.size()+(int)bd.hexes.size();K=(bits+7)/8;base=initial(bd);
 }
 void pack(const State&s,uint8_t*out)const{
  memset(out,0,K);int at=0;
  auto put=[&](unsigned v,int n){for(int i=0;i<n;i++,at++)if((v>>i)&1)out[at>>3]|=(uint8_t)(1<<(at&7));};
  uint16_t tmp[128];
  for(int i=0;i<b->n;){int j=i;while(j<b->n&&b->balls[j].color==b->balls[i].color)j++;int c=j-i;for(int k=0;k<c;k++)tmp[k]=s.p[i+k];sort(tmp,tmp+c);for(int k=0;k<c;k++)put(tmp[k],posBits);i=j;}
  for(int g:groups)put(s.gate[b->groupGates[g][0]],1);
  for(int t:teles)put(s.tele[t],1);
  for(size_t h=0;h<s.hex.size();h++)put(s.hex[h],1);
 }
 void unpack(const uint8_t*in,State&s)const{
  s=base;int at=0;
  auto get=[&](int n){unsigned v=0;for(int i=0;i<n;i++,at++)v|=(unsigned)((in[at>>3]>>(at&7))&1)<<i;return v;};
  for(int i=0;i<b->n;i++)s.p[i]=(uint16_t)get(posBits);
  for(int g:groups){unsigned v=get(1);for(int j:b->groupGates[g])s.gate[j]=(uint8_t)(v^gateRel[j]);}
  for(int t:teles)s.tele[t]=(uint8_t)get(1);
  for(size_t h=0;h<s.hex.size();h++)s.hex[h]=(uint8_t)get(1);
 }
};
static inline uint64_t hashBytes(const uint8_t*p,int n){uint64_t h=0x9E3779B97F4A7C15ULL;int i=0;for(;i+8<=n;i+=8){uint64_t v;memcpy(&v,p+i,8);h=(h^v)*0xff51afd7ed558ccdULL;h^=h>>32;}uint64_t v=0;if(i<n)memcpy(&v,p+i,n-i);h=(h^v^((uint64_t)n<<56))*0xc4ceb9fe1a85ec53ULL;h^=h>>29;return h;}
// Nodes live in fixed-size chunks of one flat byte array and hold ONLY the packed state (v0.18: no parent, depth or move per node).
// Layers are contiguous in insertion order, so `bounds` gives every node's depth; routes are rebuilt after a successful search (rebuildForward/rebuildReverse).
// An open-addressing table of node indices (compared byte for byte, so there are no hash collisions to worry about) finds duplicates.
struct Store{
 static constexpr uint32_t NONE=0xFFFFFFFFu;static constexpr int SHIFT=16;
 int K=0,stride=0;vector<unique_ptr<uint8_t[]>> chunks;vector<uint32_t> table;size_t count=0;
 vector<size_t> bounds{0}; // bounds[k] = index of the first node of layer k (the last entry opens the layer being generated)
 void init(int k){K=k;stride=K;table.assign(1<<16,NONE);bounds.assign(1,0);}
 void closeLayer(){bounds.push_back(count);}
 void reset(){chunks.clear();count=0;table.assign(1<<16,NONE);bounds.assign(1,0);} // empties the store and frees its memory (v0.24)
 int depthOf(size_t i)const{return (int)(upper_bound(bounds.begin(),bounds.end(),i)-bounds.begin())-1;}
 uint8_t* at(size_t i)const{return chunks[i>>SHIFT].get()+(i&(((size_t)1<<SHIFT)-1))*stride;}
 size_t size()const{return count;}
 uint64_t bytes()const{return (uint64_t)chunks.size()*((uint64_t)stride<<SHIFT)+(uint64_t)table.size()*4;}
 const uint8_t* key(size_t i)const{return at(i);}
 int threads=1; // workers used by rebuild()
 uint32_t find(const uint8_t*k,uint64_t h)const{size_t mask=table.size()-1,pos=h&mask;for(;;pos=(pos+1)&mask){uint32_t e=table[pos];if(e==NONE)return NONE;if(!memcmp(at(e),k,K))return e;}}
 uint32_t find(const uint8_t*k)const{return find(k,hashBytes(k,K));}
 void prefetch(uint64_t h)const{__builtin_prefetch(&table[h&(table.size()-1)]);}
 void place(uint32_t idx,uint64_t h){size_t mask=table.size()-1,pos=h&mask;while(table[pos]!=NONE)pos=(pos+1)&mask;table[pos]=idx;}
 void rebuild(size_t n,size_t slots){count=n;table.assign(slots,NONE);
#ifdef KUN_THREADS
  if(threads>1&&n>(1u<<18)){ // parallel re-insertion: the nodes are distinct, so claiming a free slot with compare-and-swap is enough
   const size_t mask=slots-1,per=(n+threads-1)/threads;vector<thread> pool;
   for(int t=0;t<threads;t++)pool.emplace_back([&,t]{const size_t a=t*per,e=min(n,a+per);for(size_t i=a;i<e;i++){size_t pos=hashBytes(at(i),K)&mask;for(;;pos=(pos+1)&mask){uint32_t exp=NONE;if(__atomic_compare_exchange_n(&table[pos],&exp,(uint32_t)i,false,__ATOMIC_RELAXED,__ATOMIC_RELAXED))break;}}});
   for(auto&x:pool)x.join();
   return;}
#endif
  for(size_t i=0;i<n;i++)place((uint32_t)i,hashBytes(at(i),K));}
 // Adds a state known to be absent (call find first). Returns its index.
 uint32_t add(const uint8_t*k){return add(k,hashBytes(k,K));}
 uint32_t add(const uint8_t*k,uint64_t h){
  if((count+1)*2>table.size())rebuild(count,table.size()*2);
  size_t idx=count;if((idx>>SHIFT)>=chunks.size())chunks.emplace_back(new uint8_t[(size_t)stride<<SHIFT]);
  memcpy(at(idx),k,K);
  count++;place((uint32_t)idx,h);return (uint32_t)idx;
 }
};
// Performs a complete move for a ball found at source, with the shared arrow clock showing `phase` (0..3; waiting is free, so the player
// picks it before the move). Returns 1 for success, 0 blocked/loop. `ann` receives the notation annotation letters: the orientation of the
// first rotating arrow met, plus (when that one is a flip arrow) the orientation of the first period-4 arrow met after it. A move that meets
// no rotating arrow has an empty annotation and is the same for every phase.
int simulate(const Board&b,const State&s,int bi,int direction,int phase,State&ns,int&delta,string&ann){
 int p=s.p[bi],h=direction;delta=1;ann.clear();int stage=0;vector<uint8_t> consumed=s.hex;vector<uint8_t> occ(b.w*b.h,0);for(int i=0;i<b.n;i++)if(i!=bi)occ[s.p[i]]=1;
 unordered_set<uint32_t> visited;bool entered=false;
 bool stopped=false;
 for(int steps=0;steps<65536;steps++){
  if(!visited.insert((uint32_t)(p*4+h)).second)return 0; // phase is fixed, so a repeated (cell, heading) is a loop
  int np,nh=h,hp=b.hop[p*4+h];
  if(hp>=0){np=hp>>2;nh=hp&3;}  // a tunnel opening replaces the step
  else{int x=p%b.w+dx[h],y=p/b.w+dy[h];if(!b.inside(x,y)){stopped=true;break;}np=b.at(x,y);}
  if(b.fixed[np]||occ[np]){stopped=true;break;}
  int gi=b.gateAt[np];if(gi>=0&&s.gate[gi]){stopped=true;break;}
  entered=true;p=np;h=nh;
  int hi=b.hexAt[p];if(hi>=0&&!consumed[hi]){consumed[hi]=1;delta+=b.hexes[hi].value;}
  int ai=b.arrowAt[p];if(ai>=0){const Arrow&a=b.arrows[ai];if(a.rotating){int o=b.arrowDir(ai,phase);if(stage==0){ann+=DIR[o];stage=a.type==2?1:2;}else if(stage==1&&a.type!=2){ann+=DIR[o];stage=2;}h=o;}else h=a.dir;}
  int ti=b.teleAt[p];if(ti>=0&&s.tele[ti]&&(b.teleports[ti].color==4||b.teleports[ti].color==b.balls[bi].color)){
   int ex=b.teleExit[ti][b.balls[bi].color];if(ex<0||!s.tele[ex]){stopped=true;break;}
   int exit=b.teleports[ex].p;if(occ[exit]){stopped=true;break;}p=exit;
  }
 }
 if(!stopped||!entered)return 0;
 ns=s;ns.p[bi]=p;ns.hex=std::move(consumed);
 int sw=b.switchAt[p];if(sw>=0){b.fireSwitch(sw,ns);}
 return 1;
}
int scoreHex(const Board&b,const State&s,int depth){int v=depth;for(int i=0;i<(int)b.hexes.size();i++)if(s.hex[i])v+=b.hexes[i].value;return v;}
bool complete(const Board&b,const State&s){for(int i=0;i<b.n;i++)if(b.goalColor[s.p[i]]!=b.balls[i].color)return false;return true;}
struct Stats{uint64_t transitions=0,expanded=0;};
// Every distinct move of every unlocked ball. Phases that give the same annotation are the same move; a move that meets no rotating arrow is tried once.
void successors(const Board&b,const State&s,Stats&stats,const function<void(Transition&&)>& emit){
 for(int i=0;i<b.n;i++){
  if(b.goalColor[s.p[i]]==b.balls[i].color)continue;
  for(int d=0;d<4;d++){
   string seen[4];bool got[4]={false,false,false,false};
   for(int ph=0;ph<b.nPhases;ph++){
    State n;int delta=0;string ann;stats.transitions++;
    if(!simulate(b,s,i,d,ph,n,delta,ann))continue;
    bool dup=false;for(int q=0;q<ph;q++)if(got[q]&&seen[q]==ann)dup=true;
    seen[ph]=ann;got[ph]=true;if(dup)continue;
    emit({std::move(n),{s.p[i],(Byte)b.balls[i].color,(Byte)d,(Byte)ph}});
    if(ann.empty())break;
   }
  }
 }
}
struct SearchResult{bool solved=false,exhaustive=false,boundProved=false,groupsOptimal=false;double decisionDensity=-1;vector<Move> path;uint64_t states=0,transitions=0,bytes=0;int depth=0;int provenMoves=0;/* balanced search: complete layers prove that no route of at most this many moves exists */string algorithm;};
struct Limits{uint64_t maxStates=3000000;/* UINT64_MAX = unlimited */uint64_t maxBytes=0;/* 0 = unlimited */double seconds=60;/* 0 = unlimited */int maxDepth=0;/* 0 = unlimited */bool scoreCap=false;long long maxScore=0;/* --max-score: only routes with score <= maxScore matter */bool verbose=true;string algorithm="auto";bool beamDynamic=false;size_t beamWidth=200000;int threads=0;/* worker threads for the exact searches; 0 = all cores (the WebAssembly build always uses 1) */uint64_t seed=1;/* --algorithm beam: states kept per layer, tie-break seed */int splitDepth=0;/* --split-depth P: bidirectional search with a shared reverse set and one forward search per state at depth P (0 = off) */int diskBuckets=256;/* --disk-buckets */string diskDir;/* --disk-dir DIR: forward layers on disk */int reverseDepth=0;/* --reverse-depth R: depth of the shared reverse set (0 = grow to about 40% of the budget) */bool difficulty=false;/* --difficulty measures decision density on the complete optimal-route graph */bool minGroups=true;/* --no-groups turns the minimum-group pass off */size_t groupCap=10000000;/* --group-cap N: most states on optimal routes the minimum-group pass handles (0 = unlimited) */};
static ostream* g_log=&cerr; // progress/diagnostic stream: stderr for the CLI, a callback stream in the WebAssembly build
#define LOG (*g_log)
using Clock=chrono::steady_clock;
struct ClockLimit{Clock::time_point start=Clock::now();double seconds;explicit ClockLimit(double s):seconds(s){} bool expired()const{return seconds>0&&chrono::duration<double>(Clock::now()-start).count()>=seconds;}double elapsed()const{return chrono::duration<double>(Clock::now()-start).count();}};
// Lower bound on the final score of any accepted route continuing from state s (reached after `depth` moves): every
// unlocked ball still needs at least one move (+1 each), and the best case collects every unconsumed negative hex.
long long scoreLowerBound(const Board&b,const State&s,int depth){long long v=scoreHex(b,s,depth);for(int i=0;i<b.n;i++)if(b.goalColor[s.p[i]]!=b.balls[i].color)v++;for(size_t i=0;i<s.hex.size();i++)if(!s.hex[i]&&b.hexes[i].value<0)v+=b.hexes[i].value;return v;}
// Objective: the lowest score (moves plus hex bonuses and penalties); among equal scores, the fewest moves.
// Without hexes the score equals the move count, so the first accepted state of the breadth-first search is optimal.
// With hexes a longer route can score lower, so the search continues past the first accepted state and prunes every
// state whose scoreLowerBound cannot beat the best score found. Equal-score routes are found in order of move count.
// Objective: the lowest score (moves plus hex bonuses and penalties); among equal scores, the fewest moves.
// Without hexes the score equals the move count, so the first accepted state of the breadth-first search is optimal.
// With hexes a longer route can score lower, so the search continues past the first accepted state and prunes every
// state whose scoreLowerBound cannot beat the best score found. Equal-score routes are found in order of move count.
// Route to node idx without stored parent pointers: the first node of the previous layer with the wanted successor is its parent
// (the one the search recorded, apart from states a bound pruned before expansion, which give an equally long, equally scored route).
vector<Move> rebuildForward(const Board&b,const Store&st,const Packer&pk,uint32_t idx){
 vector<Move> path;vector<uint8_t> cur(st.K),tmp(st.K);memcpy(cur.data(),st.key(idx),st.K);Stats stats;
 for(int d=st.depthOf(idx);d>0;d--){
  bool ok=false;
  for(size_t i=st.bounds[d-1];i<st.bounds[d]&&!ok;i++){
   State ps;pk.unpack(st.key(i),ps);
   successors(b,ps,stats,[&](Transition&& t){if(ok)return;pk.pack(t.s,tmp.data());if(!memcmp(tmp.data(),cur.data(),st.K)){ok=true;path.push_back(t.m);memcpy(cur.data(),st.key(i),st.K);}});
  }
  if(!ok)throw runtime_error("internal error: route reconstruction failed");
 }
 reverse(path.begin(),path.end());return path;
}
// Reverse store: node idx at depth d can reach the target in d moves, so one of its successors is stored at depth d-1. Returns the moves in play order.
vector<Move> rebuildReverse(const Board&b,const Store&st,const Packer&pk,uint32_t idx){
 vector<Move> path;vector<uint8_t> tmp(st.K);Stats stats;uint32_t at=idx;
 for(int d=st.depthOf(idx);d>0;d--){
  State s;pk.unpack(st.key(at),s);bool ok=false;uint32_t nx=0;
  successors(b,s,stats,[&](Transition&& t){if(ok)return;pk.pack(t.s,tmp.data());uint32_t j=st.find(tmp.data());if(j!=Store::NONE&&st.depthOf(j)==d-1){ok=true;nx=j;path.push_back(t.m);}});
  if(!ok)throw runtime_error("internal error: reverse route reconstruction failed");
  at=nx;
 }
 return path;
}
// ---- Minimum-group routes (v0.28) ----
// A group is a maximal run of consecutive moves by the same physical ball: the unit of the solution notation (RULES.md section 5), so fewer groups
// means a shorter, more natural string. Once a search has certified the optimal length D, this pass picks, among ALL routes of D moves, one with the
// fewest groups. It works on the optimal-route graph only (the states lying on some route of D moves, layered by move count), never on the search
// space, so the searches themselves store nothing extra per state. Per node s: h = fewest groups of any remaining route from s (its first group counted
// whole) and mask = the balls (canonical index in s) that can make the first move of such a route. Continuing with the ball that moved last is free and
// any other ball costs one group, so the groups still to pay after a move by ball m into t are h(t) - [m in mask(t)]; nothing more is needed.
struct GLayer{
 size_t K=0;vector<uint8_t> keys;vector<uint16_t> h;vector<uint32_t> mask;
 size_t size()const{return h.size();}
 const uint8_t* key(size_t i)const{return keys.data()+i*K;}
 long find(const uint8_t*k)const{size_t lo=0,hi=size();while(lo<hi){const size_t mid=(lo+hi)>>1;const int c=memcmp(key(mid),k,K);if(c==0)return (long)mid;if(c<0)lo=mid+1;else hi=mid;}return -1;}
 // Sorted, duplicate-free copy of the packed keys concatenated in `flat`.
 void assign(size_t k,const vector<uint8_t>&flat){
  K=k;const size_t n=K?flat.size()/K:0;vector<uint32_t> ord(n);for(size_t i=0;i<n;i++)ord[i]=(uint32_t)i;
  sort(ord.begin(),ord.end(),[&](uint32_t x,uint32_t y){return memcmp(&flat[(size_t)x*K],&flat[(size_t)y*K],K)<0;});
  keys.clear();keys.reserve(n*K);size_t cnt=0;
  for(size_t t=0;t<n;t++){const uint8_t*p=&flat[(size_t)ord[t]*K];if(cnt&&!memcmp(p,keys.data()+(cnt-1)*K,K))continue;keys.insert(keys.end(),p,p+K);cnt++;}
  h.assign(cnt,0);mask.assign(cnt,0);}
};
// Runs f(begin,end,thread) over [0,n) on up to `threads` threads (static split; read-only shared data, each thread writes only its own part).
template<class F> void parallelRange(size_t n,int threads,F f){
#ifndef KUN_THREADS
 (void)threads;
#endif
#ifdef KUN_THREADS
 const size_t th=min<size_t>((size_t)max(threads,1),(n+255)/256);
 if(th>1){const size_t per=(n+th-1)/th;vector<thread> pool;for(size_t t=1;t<th;t++){const size_t a=t*per,e=min(n,a+per);if(a<e)pool.emplace_back(f,a,e,(int)t);}f((size_t)0,min(n,per),0);for(auto&x:pool)x.join();return;}
#endif
 f((size_t)0,n,0);
}
// Index of ball i of state n in the canonical (packed) order: balls sorted by color, then by cell.
static int canonIdx(const Board&b,const State&n,int i){const int c=b.balls[i].color;int first=-1,r=0;for(int j=0;j<b.n;j++)if(b.balls[j].color==c){if(first<0)first=j;if(n.p[j]<n.p[i])r++;}return first+r;}
typedef function<void(const State&,const function<void(const State&,int,const Move&)>&)> GSucc; // successors of a state: emit(next, mover index in the parent, move)
// Average log2(a/b) along a uniformly chosen optimal successor at each step.
// Count distinct packed successor states, not move/phase aliases. Missing data is -1.
static double decisionDensity(const Packer&pk,const vector<GLayer>&L,const GSucc&succ,ClockLimit&timer){
 const int D=(int)L.size()-1;const size_t K=pk.K;
 if(D<=0||L[0].size()!=1)return -1;
 vector<double> next(L[D].size(),0);vector<uint8_t> kb(K);State st;
 for(int k=D-1;k>=0;k--){vector<double> cur(L[k].size());
  for(size_t x=0;x<L[k].size();x++){
   if((x&255)==0&&timer.expired())return -1;
   pk.unpack(L[k].key(x),st);vector<string> dest;
   succ(st,[&](const State&nx,int,const Move&){pk.pack(nx,kb.data());dest.emplace_back((const char*)kb.data(),K);});
   sort(dest.begin(),dest.end());dest.erase(unique(dest.begin(),dest.end()),dest.end());
   size_t good=0;double sum=0;
   for(const auto&d:dest){const long j=L[k+1].find((const uint8_t*)d.data());if(j>=0){good++;sum+=next[(size_t)j];}}
   if(!good)return -1;
   cur[x]=log2(double(dest.size())/double(good))+sum/good;
  }next=std::move(cur);
 }
 return next[0]/D;
}
// Backward DP over the layers L[0..D] (L[0] = the start state, L[D] = the finished positions), then a forward walk that realizes the minimum. False if the time limit hit.
static bool minGroupRoute(const Board&b,const Packer&pk,vector<GLayer>&L,const GSucc&succ,int threads,ClockLimit&timer,vector<Move>&route,int&groups){
 const int D=(int)L.size()-1;const size_t K=pk.K;
 L[D].h.assign(L[D].size(),0);L[D].mask.assign(L[D].size(),0);
 for(int k=D-1;k>=0;k--){
  GLayer&cur=L[k];const GLayer&nxt=L[k+1];vector<char> flag(max(threads,1),0);
  parallelRange(cur.size(),threads,[&](size_t a,size_t e,int tid){
   State st;vector<uint8_t> kb(K);
   for(size_t x=a;x<e;x++){
    if(((x-a)&1023)==0&&timer.expired()){flag[tid]=1;return;}
    pk.unpack(cur.key(x),st);int best=INT32_MAX;uint32_t bm=0;
    succ(st,[&](const State&nx,int i,const Move&){
     pk.pack(nx,kb.data());const long j=nxt.find(kb.data());if(j<0)return; // not on an optimal route
     const int v=1+(int)nxt.h[j]-(int)((nxt.mask[j]>>canonIdx(b,nx,i))&1);
     if(v<best){best=v;bm=0;}
     if(v==best)bm|=1u<<i;});
    if(best==INT32_MAX){flag[tid]=2;return;}
    cur.h[x]=(uint16_t)best;cur.mask[x]=bm;}
  });
  for(char c:flag){if(c==1)return false;if(c==2)throw runtime_error("internal error: minimum-group graph has a dead end");}
 }
 if(L[0].size()!=1)throw runtime_error("internal error: minimum-group graph has no unique start");
 // Walk: at each node take a move whose value equals h; when it continues the previous mover's group the next move must again be made by that ball.
 route.clear();groups=L[0].h[0];size_t pos=0;int req=-1;State st;vector<uint8_t> kb(K);
 for(int k=0;k<D;k++){
  pk.unpack(L[k].key(pos),st);const int want=L[k].h[pos];bool found=false;size_t npos=0;int nreq=-1;Move mv;
  succ(st,[&](const State&nx,int i,const Move&m){
   if(found||(req>=0&&i!=req))return;
   pk.pack(nx,kb.data());const long j=L[k+1].find(kb.data());if(j<0)return;
   const int it=canonIdx(b,nx,i);const bool merged=(L[k+1].mask[j]>>it)&1;
   if(1+(int)L[k+1].h[j]-(merged?1:0)!=want)return;
   found=true;npos=(size_t)j;nreq=merged?it:-1;mv=m;});
  if(!found)throw runtime_error("internal error: minimum-group route reconstruction failed");
  route.push_back(mv);pos=npos;req=nreq;
 }
 return true;
}
// Self-check (KUN_VERIFY_GROUPS=1, tests only): exact cost-to-go for every (node, last mover) pair without the mask shortcut must equal h - [last in mask].
static void verifyGroupDP(const Board&b,const Packer&pk,const vector<GLayer>&L,const GSucc&succ){
 const int D=(int)L.size()-1,n=b.n;const size_t K=pk.K;vector<vector<uint16_t>> C(D+1);C[D].assign(L[D].size()*(n+1),0);vector<uint8_t> kb(K);State st;
 for(int k=D-1;k>=0;k--){
  C[k].assign(L[k].size()*(n+1),0xFFFF);
  for(size_t x=0;x<L[k].size();x++){
   pk.unpack(L[k].key(x),st);
   succ(st,[&](const State&nx,int i,const Move&){pk.pack(nx,kb.data());const long j=L[k+1].find(kb.data());if(j<0)return;const int it=canonIdx(b,nx,i);
    for(int l=-1;l<n;l++){const int v=(i==l?0:1)+C[k+1][(size_t)j*(n+1)+it+1];uint16_t&c=C[k][x*(n+1)+l+1];if(v<c)c=(uint16_t)v;}});
   for(int l=-1;l<n;l++){const int want=(int)L[k].h[x]-(l>=0?(int)((L[k].mask[x]>>l)&1):0);
    if((int)C[k][x*(n+1)+l+1]!=want)throw runtime_error("internal error: group DP self-check failed (layer "+to_string(k)+")");}
  }
 }
}
static bool groupSelfCheck(){const char*v=getenv("KUN_VERIFY_GROUPS");return v&&*v&&*v!='0';}
// Forward-search variant (no hexes): `st` holds the complete layers 0..D-1 of a breadth-first search that found a route of D moves. The finished positions are
// re-derived from layer D-1, then every layer is marked backwards (a state is good when a move leads to a good state one layer up), which costs one more
// expansion of the searched layers and one byte per state.
static bool groupRouteForward(const Board&b,const Limits&lim,ClockLimit&timer,const Packer&pk,const Store&st,int D,vector<Move>&route,int&groups,double&density){
 const size_t K=pk.K,cap=lim.groupCap?lim.groupCap:SIZE_MAX;const int th=lim.threads;
 if(D<2||b.n>32||(int)st.bounds.size()<D+1)return false;
 GSucc succ=[&](const State&s,const function<void(const State&,int,const Move&)>&emit){Stats stt;successors(b,s,stt,[&](Transition&& t){int i=0;while(i<b.n&&s.p[i]!=t.m.source)i++;emit(t.s,i,t.m);});};
 vector<vector<uint8_t>> part(max(th,1));
 parallelRange(st.bounds[D]-st.bounds[D-1],th,[&](size_t a,size_t e,int tid){State ps;Stats stt;vector<uint8_t> kb(K);
  for(size_t x=a;x<e;x++){pk.unpack(st.key(st.bounds[D-1]+x),ps);successors(b,ps,stt,[&](Transition&& t){if(!complete(b,t.s))return;pk.pack(t.s,kb.data());part[tid].insert(part[tid].end(),kb.begin(),kb.end());});}});
 vector<uint8_t> flat;for(auto&p:part){flat.insert(flat.end(),p.begin(),p.end());p.clear();p.shrink_to_fit();}
 vector<GLayer> L(D+1);L[D].assign(K,flat);
 vector<uint8_t> good(st.bounds[D],0);size_t total=L[D].size();
 for(int k=D-1;k>=0;k--){
  if(timer.expired())return false;
  const size_t lo=st.bounds[k],hi=st.bounds[k+1],nlo=k+1<D?st.bounds[k+1]:0,nhi=k+1<D?st.bounds[k+2]:0;
  parallelRange(hi-lo,th,[&](size_t a,size_t e,int){State ps;Stats stt;vector<uint8_t> kb(K);
   for(size_t x=lo+a;x<lo+e;x++){pk.unpack(st.key(x),ps);bool g=false;
    successors(b,ps,stt,[&](Transition&& t){if(g)return;pk.pack(t.s,kb.data());
     if(k==D-1){if(L[D].find(kb.data())>=0)g=true;}
     else{const uint32_t j=st.find(kb.data());if(j!=Store::NONE&&j>=nlo&&j<nhi&&good[j])g=true;}});
    good[x]=g;}});
  vector<uint8_t> fl;size_t cnt=0;for(size_t x=lo;x<hi;x++)if(good[x]){fl.insert(fl.end(),st.key(x),st.key(x)+K);cnt++;}
  total+=cnt;if(total>cap){LOG<<"minimum-group pass skipped: the optimal-route graph exceeds --group-cap "<<lim.groupCap<<" states\n";return false;}
  L[k].assign(K,fl);
 }
 if(lim.verbose)LOG<<"minimum-group pass: "<<total<<" states on optimal routes (of "<<st.bounds[D]<<" searched) elapsed "<<timer.elapsed()<<"s\n";
 if(!minGroupRoute(b,pk,L,succ,th,timer,route,groups)){LOG<<"minimum-group pass abandoned: time limit\n";return false;}
 if(lim.difficulty)try{density=decisionDensity(pk,L,succ,timer);}catch(const bad_alloc&){/* preserve the optimal route */}
 if(groupSelfCheck())verifyGroupDP(b,pk,L,succ);
 return true;
}
// ---- Parallel layer expansion (v0.19) ----
// A layer of parents [lo,hi) is cut into tasks of TASK_PARENTS parents, BATCH_TASKS tasks per batch. In each batch the tasks run in parallel:
// gen(parent, buffer, transitions) only READS the stores and appends candidate records to its task buffer. Then the main thread merges the
// buffers in task order (merge(buffer): deduplicate against the stores, add, meeting/acceptance checks), so insertion order, routes and counts
// are independent of the number of threads. The task/batch layout is fixed for the same reason. merge returns false to stop.
static constexpr size_t TASK_PARENTS=1024,BATCH_TASKS=32;
template<class Gen,class Merge,class Stop>
void expandLayer(size_t lo,size_t hi,int threads,uint64_t&transitions,Gen gen,Merge merge,Stop stop){
 vector<vector<uint8_t>> bufs(BATCH_TASKS);vector<uint64_t> trs(BATCH_TASKS,0);
 for(size_t base=lo;base<hi;){
  if(stop())return;
  const size_t span=min(hi-base,TASK_PARENTS*BATCH_TASKS),nt=(span+TASK_PARENTS-1)/TASK_PARENTS;
  auto work=[&](size_t t){bufs[t].clear();trs[t]=0;const size_t a=base+t*TASK_PARENTS,e=min(base+span,a+TASK_PARENTS);for(size_t i=a;i<e;i++)gen(i,bufs[t],trs[t]);};
#ifdef KUN_THREADS
  const size_t th=min<size_t>((size_t)max(threads,1),nt);
  if(th>1){atomic<size_t> next{0};auto run=[&]{for(size_t t;(t=next++)<nt;)work(t);};vector<thread> pool;for(size_t k=1;k<th;k++)pool.emplace_back(run);run();for(auto&x:pool)x.join();}
  else
#endif
  for(size_t t=0;t<nt;t++)work(t);
  for(size_t t=0;t<nt;t++){transitions+=trs[t];if(!merge(bufs[t]))return;}
  base+=span;
 }
}
SearchResult forwardBFS(const Board&b,const Limits&lim,ClockLimit&timer,const Packer&pk){SearchResult out;out.algorithm="forward BFS";State s0=initial(b);
 Store store;store.init(pk.K);store.threads=lim.threads;vector<uint8_t> key(pk.K);pk.pack(s0,key.data());store.add(key.data());store.closeLayer();
 if(complete(b,s0)){out.solved=true;out.exhaustive=true;out.states=1;out.bytes=store.bytes();return out;}
 const bool byScore=!b.hexes.empty();
 const bool prune=byScore||lim.scoreCap; // bound-based pruning: needed for the score objective with hexes, and for --max-score
 long long negAll=0;for(const auto&h:b.hexes)if(h.value<0)negAll+=h.value;
 long long best=lim.scoreCap?lim.maxScore+1:LLONG_MAX; // routes must score below best; --max-score S starts it at S+1
 auto full=[&](){return store.size()>=lim.maxStates||(lim.maxBytes&&store.bytes()>=lim.maxBytes);};
 uint32_t found=0;bool success=false,limit=false,depthCut=false;uint64_t transitions=0;int dep=0;size_t lo=0,hi=1;
 const size_t K=pk.K,R=K+17; // candidate record: packed state, hash, value (score if accepted, else lower bound), accepted flag
 auto gen=[&](size_t parent,vector<uint8_t>&buf,uint64_t&tr){
  thread_local vector<uint8_t> kb;kb.resize(K);
  State ps;pk.unpack(store.key(parent),ps);
  if(prune&&scoreLowerBound(b,ps,dep)>=best)return; // cannot beat the best route found so far or the --max-score bound
  Stats st;
  successors(b,ps,st,[&](Transition&& t){pk.pack(t.s,kb.data());const uint64_t h=hashBytes(kb.data(),K);if(store.find(kb.data(),h)!=Store::NONE)return;
   const bool acc=complete(b,t.s);const long long v=acc?scoreHex(b,t.s,dep+1):(prune?scoreLowerBound(b,t.s,dep+1):0);
   const size_t at=buf.size();buf.resize(at+R);memcpy(&buf[at],kb.data(),K);memcpy(&buf[at+K],&h,8);memcpy(&buf[at+K+8],&v,8);buf[at+K+16]=acc;});
  tr+=st.transitions;};
 auto merge=[&](vector<uint8_t>&buf){
  for(size_t o=0;o<buf.size();o+=R){
   if(o+16*R<buf.size()){uint64_t hp;memcpy(&hp,&buf[o+16*R+K],8);store.prefetch(hp);}
   const uint8_t*k=&buf[o];uint64_t h;long long v;memcpy(&h,k+K,8);memcpy(&v,k+K+8,8);const bool acc=k[K+16];
   if(store.find(k,h)!=Store::NONE)continue; // duplicate within this layer (the workers only saw earlier layers)
   if(prune&&v>=best)continue; // a finished route that cannot beat the incumbent or the bound, or a state whose lower bound cannot
   if(lim.maxDepth>0&&dep+1>=lim.maxDepth){ // Last allowed layer: only test acceptance. These states are never expanded, so they are not stored unless accepted.
    if(acc){if(v<best){best=v;found=store.add(k,h);success=true;}}else depthCut=true;
    continue;}
   if(full()){limit=true;return false;}
   const uint32_t ni=store.add(k,h);
   if(acc&&v<best){best=v;found=ni;success=true;}
   if(success&&!byScore)return false;
  }
  return true;};
 auto stop=[&]{if(full()||timer.expired())limit=true;return limit||(success&&!byScore);};
 while(lo<hi&&!(success&&!byScore)){
  if(full()||timer.expired()){limit=true;break;}
  if(dep>0)store.closeLayer();
  if(lim.verbose){LOG<<"forward depth "<<dep<<" visited "<<store.size()<<" elapsed "<<timer.elapsed()<<"s";if(success)LOG<<" best score "<<best;LOG<<"\n";}
  expandLayer(lo,hi,lim.threads,transitions,gen,merge,stop);
  if(limit)break;
  lo=hi;hi=store.size();dep++;
 }
 out.states=store.size();out.bytes=store.bytes();out.transitions=transitions;out.solved=success;
 const bool covered=!limit; // every state within the limits was explored
 if(success){
  // Without hexes the first accepted state is shortest. With hexes the whole space must be covered; under --max-depth D a longer
  // route (more than D moves) scores at least D+1 plus every negative hex, so it can only matter if that bound is below best.
  out.exhaustive=!byScore?true:covered&&(!depthCut||(long long)lim.maxDepth+1+negAll>=best);
  out.depth=store.depthOf(found);
  vector<Move> gp;int gg=0;
  if(!byScore&&lim.minGroups&&out.depth>=2&&groupRouteForward(b,lim,timer,pk,store,out.depth,gp,gg,out.decisionDensity)){out.path=std::move(gp);out.groupsOptimal=true;}else out.path=rebuildForward(b,store,pk,found);
 }else{out.exhaustive=covered&&!depthCut&&!lim.scoreCap;out.boundProved=covered&&(depthCut||lim.scoreCap);} // with --max-score pruned states mean no UNSOLVABLE claim, only 'no route within the bound'
 return out;
}
// Fast move for the bidirectional search (no hexes). `phase` is the arrow clock phase; `rot` reports whether a rotating arrow was met.
int fastEnd(const Board&b,const State&s,int i,int d,int phase,bool&rot){
 static thread_local array<uint32_t,MAX_CELLS*4> visited{};
 static thread_local uint32_t ticket=0;
 if(++ticket==0){visited.fill(0);ticket=1;}
 int p=s.p[i],h=d;bool entered=false,stopped=false;rot=false;
 for(int steps=0;steps<MAX_CELLS*4;steps++){
  uint32_t &stamp=visited[p*4+h];if(stamp==ticket)return -1;stamp=ticket;
  int np,nh=h,hp=b.hop[p*4+h];
  if(hp>=0){np=hp>>2;nh=hp&3;}
  else{int x=p%b.w+dx[h],y=p/b.w+dy[h];if(!b.inside(x,y)){stopped=true;break;}np=b.at(x,y);}
  if(b.fixed[np]){stopped=true;break;}
  int gate=b.gateAt[np];if(gate>=0&&s.gate[gate]){stopped=true;break;}
  bool occupied=false;for(int j=0;j<b.n;j++)if(j!=i&&s.p[j]==np){occupied=true;break;}
  if(occupied){stopped=true;break;}
  entered=true;p=np;h=nh;
  int ai=b.arrowAt[p];if(ai>=0){if(b.arrows[ai].rotating)rot=true;h=b.arrowDir(ai,phase);}
  int ti=b.teleAt[p];if(ti>=0&&s.tele[ti]&&(b.teleports[ti].color==4||b.teleports[ti].color==b.balls[i].color)){
   int ex=b.teleExit[ti][b.balls[i].color];if(ex<0||!s.tele[ex]){stopped=true;break;}
   int exit=b.teleports[ex].p;
   bool occ=false;for(int j=0;j<b.n;j++)if(j!=i&&s.p[j]==exit){occ=true;break;}
   if(occ){stopped=true;break;}p=exit;
  }
 }
 return stopped&&entered?p:-1; // Reject loops (all 4*cell states exhausted).
}
// Backward ray-cast: appends (cell*4+heading), sorted, for every start from which fastEnd(b,s,i,heading,phase) returns dest, i.e. every
// way ball i can make one move that ends at dest. Walks the move automaton backwards from the stopping condition. Its states are
// the pre-step (cell, heading) pairs of fastEnd; the forward map is deterministic, so every state is reached at most once and no
// loop test is needed. Tunnels are extra edges (hopFrom). The cost is the size of the preimage rather than cells x 4 simulated moves.
void backReach(const Board&b,const State&s,int i,int dest,int phase,vector<int>&out){
 static thread_local array<uint32_t,MAX_CELLS*4> seen{};
 static thread_local uint32_t ticket=0;
 static thread_local vector<int> queue;
 if(++ticket==0){seen.fill(0);ticket=1;}
 queue.clear();out.clear();
 const int color=b.balls[i].color;
 auto occupied=[&](int c){for(int j=0;j<b.n;j++)if(j!=i&&s.p[j]==c)return true;return false;};
 auto enterable=[&](int c){if(b.fixed[c])return false;int g=b.gateAt[c];if(g>=0&&s.gate[g])return false;return !occupied(c);};
 auto trigger=[&](int c){int t=b.teleAt[c];return t>=0&&s.tele[t]&&(b.teleports[t].color==4||b.teleports[t].color==color);};
 auto pushState=[&](int c,int h){int k=c*4+h;if(seen[k]!=ticket){seen[k]=ticket;queue.push_back(k);}};
 // Pushes every pre-step state whose single step enters cell c with incoming heading h: the plain step from the cell behind c (unless that
 // side is a tunnel opening, which replaces the step) and the tunnel that leaves into c with that heading.
 auto arrive=[&](int c,int h){
  int x=c%b.w-dx[h],y=c/b.w-dy[h];
  if(b.inside(x,y)){int pc=b.at(x,y);if(b.hop[pc*4+h]<0)pushState(pc,h);}
  int f=b.hopFrom[c*4+h];if(f>=0)pushState(f>>2,f&3);
 };
 // Seeds. (1) The ball stands on dest heading h and its next step (through a tunnel if there is one) is blocked.
 for(int h=0;h<4;h++){
  int hp=b.hop[dest*4+h],n;
  if(hp>=0)n=hp>>2;else{int x=dest%b.w+dx[h],y=dest/b.w+dy[h];if(!b.inside(x,y)){pushState(dest,h);continue;}n=b.at(x,y);}
  if(!enterable(n))pushState(dest,h);
 }
 // (2) The ball enters a teleport cell (dest) whose exit is occupied and stops on it.
 if(trigger(dest)&&enterable(dest)){
  const int ti=b.teleAt[dest],ex=b.teleExit[ti][color];
  if(ex<0||!s.tele[ex]||occupied(b.teleports[ex].p))for(int h=0;h<4;h++)arrive(dest,h);
 }
 const size_t seedCount=queue.size();
 // Preimages of the pre-step state (c,h): one entry into a cell (plus arrow and teleport effects) that leaves the ball there.
 for(size_t qi=0;qi<queue.size();qi++){
  const int c=queue[qi]>>2,h=queue[qi]&3;
  if(trigger(c)){
   // c is the exit of a teleport the ball entered at another endpoint (exit must be free; the entry cell needs only to be enterable).
   if(occupied(c))continue;
   const int ci=b.teleAt[c];
   for(int e=0;e<(int)b.teleports.size();e++){
    if(e==ci||!s.tele[e]||!(b.teleports[e].color==4||b.teleports[e].color==color)||b.teleExit[e][color]!=ci)continue;
    const int entry=b.teleports[e].p;
    if(!enterable(entry))continue;
    int ai=b.arrowAt[entry];
    if(ai>=0){if(b.arrowDir(ai,phase)==h)for(int hh=0;hh<4;hh++)arrive(entry,hh);}
    else arrive(entry,h);
   }
  }else{
   if(!enterable(c))continue;
   int ai=b.arrowAt[c];
   if(ai>=0){if(b.arrowDir(ai,phase)==h)for(int hh=0;hh<4;hh++)arrive(c,hh);}
   else arrive(c,h);
  }
 }
 // The seeds standing on dest are zero-length moves (blocked at once) and are dropped; a start on dest that was reached by the walk is a move that loops back over its own start cell (v0.24: it used to be dropped as well).
 for(size_t q=0;q<queue.size();q++){const int k=queue[q];if((k>>2)==dest&&q<seedCount)continue;out.push_back(k);}
 sort(out.begin(),out.end());
}
// ---- Bidirectional BFS (SOLVER-017) ----
// Both searches share one state/memory budget and alternate: each step expands a whole
// layer of whichever side currently has the smaller frontier, and every new state is checked against the other side (from both
// directions). Certification: if the forward side is complete to depth fd and the reverse side to depth rd, every route of at most
// fd+rd moves has been found, so the best candidate is optimal once fd+rd >= best-1 (or no route exists within fd+rd moves).
// All moves from st through fastEnd (hex-free boards): emit(next, mover index, move). Phases are only varied when a rotating arrow is met; duplicates are harmless.
template<class F> void fastSuccessors(const Board&b,const State&st,F&& emit){
 for(int i=0;i<b.n;i++){
  if(b.goalColor[st.p[i]]==b.balls[i].color)continue;
  for(int d=0;d<4;d++){
   for(int ph=0;ph<b.nPhases;ph++){
    bool rot=false;const int np=fastEnd(b,st,i,d,ph,rot);
    if(np>=0){State next=st;next.p[i]=np;const int swi=b.switchAt[np];if(swi>=0)b.fireSwitch(swi,next);Move m;m.source=st.p[i];m.color=(uint8_t)b.balls[i].color;m.dir=(uint8_t)d;m.phase=(uint8_t)ph;emit(next,i,m);}
    if(!rot)break;
   }
  }
 }
}
SearchResult bidirectional(const Board&b,const Limits&lim,ClockLimit&timer,const Packer&pk){
 SearchResult out;out.algorithm="bidirectional BFS";int D=lim.maxDepth>0?lim.maxDepth:INT32_MAX; // D: only paths of at most D moves matter
 if(!b.staticReverse)return out;
 State start=initial(b),target=start;
 for(int c=0;c<4;c++){
  vector<int> loc;for(int v:b.goals)if(v/MAX_CELLS==c)loc.push_back(v%MAX_CELLS);sort(loc.begin(),loc.end());
  int idx=0;for(int i=0;i<b.n;i++)if(b.balls[i].color==c){if(idx>=(int)loc.size())return out;target.p[i]=loc[idx++];}
 }
 if(complete(b,start)){out.solved=true;out.exhaustive=true;out.states=1;return out;} // already docked: zero moves, score 0
 // Enumerate all possible terminal polarities of the switch-controlled gate groups and teleports. Gates belonging to
 // a group always toggle together, so their relative active states are invariant: a group needs only ONE bit, not k bits.
 // Gate groups and teleports no switch controls never change, so they stay at their initial state.
 Store rev;rev.init(pk.K);rev.threads=lim.threads;vector<uint8_t> key(pk.K);
 const int groupCount=(int)pk.groups.size(),teleCount=(int)pk.teles.size();
 if(groupCount+teleCount>16){if(lim.verbose)LOG<<"too many terminal gate/teleport configurations for reverse seeds\n";return out;}
 uint64_t variants=1ULL<<(groupCount+teleCount);
 if(variants>lim.maxStates/4){if(lim.verbose)LOG<<"terminal configurations exceed reverse budget\n";return out;}
 for(uint64_t mask=0;mask<variants;mask++){
  State candidate=target;
  for(int g=0;g<groupCount;g++)if(mask&(1ULL<<g))for(int j:b.groupGates[pk.groups[g]])candidate.gate[j]^=1;
  for(int k=0;k<teleCount;k++)if(mask&(1ULL<<(groupCount+k)))candidate.tele[pk.teles[k]]^=1;
  bool valid=true;
  for(int i=0;i<b.n;i++){
   int gi=b.gateAt[candidate.p[i]];
   if(gi>=0&&candidate.gate[gi])valid=false;
  }
  if(!valid)continue;
  pk.pack(candidate,key.data());
  if(rev.find(key.data())!=Store::NONE)continue;
  rev.add(key.data());
 }
 if(rev.size()==0)return out;
 rev.closeLayer();
 if(lim.verbose)LOG<<"reverse target seeds "<<rev.size()<<" ("<<variants<<" configurations)\n";
 Store fwd;fwd.init(pk.K);fwd.threads=lim.threads;pk.pack(start,key.data());fwd.add(key.data());fwd.closeLayer();
 int best=INT32_MAX;uint32_t fMeet=0,rMeet=0;uint64_t transitions=0;
 auto record=[&](uint32_t fi,uint32_t ri){int len=fwd.depthOf(fi)+rev.depthOf(ri);if(len<best){best=len;fMeet=fi;rMeet=ri;if(lim.verbose)LOG<<"candidate "<<best<<" moves (forward "<<fwd.depthOf(fi)<<", reverse "<<rev.depthOf(ri)<<")\n";}};
 auto meetF=[&](uint32_t fi){uint32_t ri=rev.find(fwd.key(fi));if(ri!=Store::NONE)record(fi,ri);};
 meetF(0);
 auto full=[&](){return rev.size()+fwd.size()>=lim.maxStates||(lim.maxBytes&&rev.bytes()+fwd.bytes()>=lim.maxBytes);};
 int fd=0,rd=0;size_t fHead=0,fEnd=1,rHead=0,rEnd=rev.size();bool limited=false,certified=false,exhausted=false,early=false;
 const size_t K=pk.K,R=K+12; // candidate record: packed state, hash, index of the same state in the opposite store (or NONE)
 auto genF=[&](size_t fh,vector<uint8_t>&buf,uint64_t&tr){
  thread_local vector<uint8_t> kb;kb.resize(K);
  State st;pk.unpack(fwd.key(fh),st);
  for(int i=0;i<b.n;i++){
   if(b.goalColor[st.p[i]]==b.balls[i].color)continue;
   for(int d=0;d<4;d++){
    for(int ph=0;ph<b.nPhases;ph++){
     bool rot=false;tr++;int np=fastEnd(b,st,i,d,ph,rot);
     if(np>=0){
      State next=st;next.p[i]=np;
      int swi=b.switchAt[np];if(swi>=0)b.fireSwitch(swi,next);
      pk.pack(next,kb.data());const uint64_t h=hashBytes(kb.data(),K);
      if(fwd.find(kb.data(),h)==Store::NONE){const uint32_t o=rev.find(kb.data(),h);const size_t at=buf.size();buf.resize(at+R);memcpy(&buf[at],kb.data(),K);memcpy(&buf[at+K],&h,8);memcpy(&buf[at+K+8],&o,4);}
     }
     if(!rot)break; // no rotating arrow met: the same for every phase
    }
   }
  }
 };
 // Calls emit(key,hash) for the packed key of every predecessor of the state `targetKey` (each state with one move leading to it).
 auto forEachPred=[&](const uint8_t*tk,uint64_t&tr,auto&&emit){
  thread_local vector<uint8_t> kb,targetKey,checkKey;thread_local vector<int> starts;kb.resize(K);targetKey.resize(K);checkKey.resize(K);
  State targetState;pk.unpack(tk,targetState);pk.pack(targetState,targetKey.data());
  // Predecessors of the target for each ball i: ball i made one move from p in direction d and ended at dest while every other ball stayed put.
  // The predecessor board (other balls, gates, teleports, with the preceding switch undone) does not depend on the start cell, so all valid
  // starts come from one backward ray-cast from dest over the move automaton instead of simulating every (cell, direction) pair.
  for(int i=0;i<b.n;i++){
   const int dest=targetState.p[i];
   State tmpl=targetState;
   // Undo the switch activated by the preceding move. The blocked-closing rule is determined by the *post*-move occupancy, not source occupancy.
   const int swi=b.switchAt[dest];
   if(swi>=0)b.undoSwitch(swi,tmpl,targetState);
   for(int ph=0;ph<b.nPhases;ph++){
    backReach(b,tmpl,i,dest,ph,starts);
    for(int sd:starts){
     const int p=sd>>2;
     // Previously occupied target goal cannot be departed; all other balls stay fixed.
     if(b.fixed[p]||b.goalColor[p]==b.balls[i].color)continue;
     // v0.24: no gate test on the start cell. A ball may start a move on a cell whose gate is closed (the initial position can have a ball inside a closed gate, and the forward
     // move generator lets it leave), and a switch pressed by the move itself may close or open the start cell's gate behind the ball. The `check` replay below validates every candidate.
     bool occupied=false;for(int j=0;j<b.n;j++)if(j!=i&&targetState.p[j]==p){occupied=true;break;}if(occupied)continue;
     tr++;
     State predecessor=tmpl;predecessor.p[i]=p;
     // Replay the switch's effects to reject invalid reverse candidates.
     State check=predecessor;check.p[i]=dest;
     if(swi>=0)b.fireSwitch(swi,check);
     pk.pack(check,checkKey.data());if(memcmp(checkKey.data(),targetKey.data(),K))continue;
     pk.pack(predecessor,kb.data());emit(kb.data(),hashBytes(kb.data(),K));
    }
   }
  }
 };
 auto genR=[&](size_t rh,vector<uint8_t>&buf,uint64_t&tr){
  forEachPred(rev.key(rh),tr,[&](const uint8_t*kb,uint64_t h){
   if(rev.find(kb,h)==Store::NONE){const uint32_t o=fwd.find(kb,h);const size_t at=buf.size();buf.resize(at+R);memcpy(&buf[at],kb,K);memcpy(&buf[at+K],&h,8);memcpy(&buf[at+K+8],&o,4);}
  });
 };
 // Route to a forward node without scanning layers (v0.22): at each depth the stored predecessor one layer lower is found by looking up the
 // state's predecessors (the same enumeration the reverse search uses) instead of expanding the previous layer until a parent turns up.
 auto rebuildForwardFast=[&](const Store&S,uint32_t idx){
  vector<Move> path;vector<uint8_t> cur(K),tmp(K);memcpy(cur.data(),S.key(idx),K);Stats stats;uint64_t tr=0;
  for(int d=S.depthOf(idx);d>0;d--){
   uint32_t parent=Store::NONE;
   forEachPred(cur.data(),tr,[&](const uint8_t*kb,uint64_t h){if(parent!=Store::NONE)return;const uint32_t j=S.find(kb,h);if(j!=Store::NONE&&S.depthOf(j)==d-1)parent=j;});
   if(parent==Store::NONE)throw runtime_error("internal error: route reconstruction failed");
   State ps;pk.unpack(S.key(parent),ps);bool ok=false;
   successors(b,ps,stats,[&](Transition&& t){if(ok)return;pk.pack(t.s,tmp.data());if(!memcmp(tmp.data(),cur.data(),K)){ok=true;path.push_back(t.m);}});
   if(!ok)throw runtime_error("internal error: route reconstruction failed");
   memcpy(cur.data(),S.key(parent),K);
  }
  reverse(path.begin(),path.end());return path;
 };
 auto mergeInto=[&](Store&sd,bool forward,vector<uint8_t>&buf){
  for(size_t o=0;o<buf.size();o+=R){
   if(o+16*R<buf.size()){uint64_t hp;memcpy(&hp,&buf[o+16*R+K],8);sd.prefetch(hp);}
   const uint8_t*k=&buf[o];uint64_t h;uint32_t other;memcpy(&h,k+K,8);memcpy(&other,k+K+8,4);
   if(sd.find(k,h)!=Store::NONE)continue; // duplicate within this layer
   if(full()){limited=true;return false;}
   const uint32_t idx=sd.add(k,h);
   if(other!=Store::NONE){if(forward)record(idx,other);else record(other,idx);}
   // Early certification (v0.22): the completed layers prove that no route of at most fd+rd moves exists, so a candidate of at most fd+rd+1 moves
   // (the first one found in the layer in progress) is optimal and the rest of the layer need not be expanded.
   if(best!=INT32_MAX){const int need=min(best-1,D);if((long long)fd+rd>=need){early=true;return false;}}
  }
  return true;};
 auto stop=[&]{if(timer.expired()||full())limited=true;return limited;};

 // Phase A of the split and disk searches: reverse layers up to --reverse-depth, or (without it) while the next layer is estimated (1.6x the last) to keep the reverse set within 40% of the budget.
 // Returns true when the time or state limit interrupted it (certified/early are set by mergeInto).
 auto buildReverse=[&]()->bool{
  if(lim.reverseDepth<=0&&lim.maxStates==UINT64_MAX&&lim.maxBytes==0)throw runtime_error("--split-depth and --disk-dir need --reverse-depth or a --max-states/--max-memory budget");
  while(true){
   if(timer.expired()||limited)return true;
   if(lim.reverseDepth>0&&rd>=lim.reverseDepth)break;
   if(rEnd==rHead)break; // the reverse set is complete
   if(lim.reverseDepth<=0){
    const double next=1.6*(double)(rEnd-rHead);bool over=false;
    if(lim.maxStates!=UINT64_MAX)over=(double)rev.size()+next>0.4*(double)lim.maxStates;
    if(lim.maxBytes)over=over||(double)rev.bytes()+next*(double)(K+8)>0.4*(double)lim.maxBytes;
    if(over)break;
   }
   expandLayer(rHead,rEnd,lim.threads,transitions,genR,[&](vector<uint8_t>&buf){return mergeInto(rev,false,buf);},stop);
   if(early){certified=true;break;}
   if(limited)return true;
   rHead=rEnd;rd++;rEnd=rev.size();rev.closeLayer();
   if(lim.verbose)LOG<<"reverse depth "<<rd<<" states "<<rev.size()<<" elapsed "<<timer.elapsed()<<"s\n";
  }
  return false;
 };

 // ---- Disk forward search (v0.25) ----
 // The reverse set stays in RAM (built exactly as for --split-depth). The forward layers live on disk in hash buckets: every layer is a set of files L<depth>_<bucket>.bin of packed keys.
 // Expanding layer d reads its bucket files, writes every successor to a candidate file of the successor's bucket (meeting the reverse set on the way), then each bucket is deduplicated
 // against ALL its earlier layers (loaded into a hash table one bucket at a time) and the survivors form layer d+1. Only sequential file access; every state is expanded exactly once.
 // RAM = reverse set + per-thread bucket tables, so the forward side is limited by disk space only (about one packed key per state plus one layer of candidates).
 if(!lim.diskDir.empty()){
#ifndef KUN_THREADS
  throw runtime_error("--disk-dir is not available in the WebAssembly build");
#else
  namespace fs=std::filesystem;
  if(lim.splitDepth>0)throw runtime_error("--disk-dir and --split-depth cannot be combined");
  const int M=max(1,min(lim.diskBuckets,65536));const int nth=max(lim.threads,1);
  const fs::path dir(lim.diskDir);std::error_code ec;fs::create_directories(dir,ec);if(ec)throw runtime_error("cannot create "+lim.diskDir+": "+ec.message());
  struct Cleanup{fs::path d;~Cleanup(){std::error_code e;for(auto&it:fs::directory_iterator(d,e)){const string n=it.path().filename().string();if(!n.empty()&&(n[0]=='L'||n[0]=='C')&&it.path().extension()==".bin")fs::remove(it.path(),e);}}} cleanup{dir};
  auto bucketOf=[&](uint64_t h)->int{return (int)((h>>32)%(uint64_t)M);};
  auto layerPath=[&](int d,int bk){return (dir/("L"+to_string(d)+"_"+to_string(bk)+".bin")).string();};
  auto candPath=[&](int bk){return (dir/("C"+to_string(bk)+".bin")).string();};
  auto readAll=[&](const string&path,vector<uint8_t>&data){FILE*f=fopen(path.c_str(),"rb");if(!f)throw runtime_error("cannot read "+path);fseek(f,0,SEEK_END);const long n=ftell(f);fseek(f,0,SEEK_SET);data.resize((size_t)n);if(n>0&&fread(data.data(),1,(size_t)n,f)!=(size_t)n){fclose(f);throw runtime_error("short read of "+path);}fclose(f);};
  auto writeAll=[&](const string&path,const vector<uint8_t>&data){FILE*f=fopen(path.c_str(),"wb");if(!f)throw runtime_error("cannot write "+path+" (disk full or directory not writable?)");if(!data.empty()&&fwrite(data.data(),1,data.size(),f)!=data.size()){fclose(f);throw runtime_error("write failed on "+path+" (disk full?)");}if(fclose(f)!=0)throw runtime_error("write failed on "+path+" (disk full?)");};
  bool interrupted=buildReverse();
  std::atomic<int> bestD(best);vector<uint8_t> meetKey(K);int meetDepth=-1;uint32_t rMeetD=0;std::mutex meetMu;
  vector<vector<uint64_t>> cnt; // cnt[d][bucket]: states of layer d in that bucket
  cnt.emplace_back(M,0);
  {const uint64_t h=hashBytes(fwd.key(0),K);vector<uint8_t> one(fwd.key(0),fwd.key(0)+K);cnt[0][bucketOf(h)]=1;
   for(int bk=0;bk<M;bk++)if(cnt[0][bk])writeAll(layerPath(0,bk),one);
   if(best!=INT32_MAX){memcpy(meetKey.data(),fwd.key(0),K);meetDepth=0;rMeetD=rMeet;}}
  uint64_t forwardStates=1,candidates=0;
  while(!interrupted&&!certified){
   if(timer.expired()){interrupted=true;break;}
   {const int bn=bestD.load();const int need=min(bn==INT32_MAX?INT32_MAX:bn-1,D);if(need!=INT32_MAX&&(long long)fd+rd>=need){certified=true;break;}}
   uint64_t layerTotal=0;for(int bk=0;bk<M;bk++)layerTotal+=cnt[fd][bk];
   if(layerTotal==0){exhausted=true;break;}
   const int nd=fd+1;
   // 1. expand layer fd into candidate files
   vector<FILE*> cf(M,nullptr);vector<std::mutex> cmu(M);
   for(int bk=0;bk<M;bk++){cf[bk]=fopen(candPath(bk).c_str(),"wb");if(!cf[bk])throw runtime_error("cannot write "+candPath(bk)+" (disk full or directory not writable?)");}
   struct TL{vector<vector<uint8_t>> ob;vector<uint8_t> ck;vector<uint64_t> ch;uint64_t tr=0,written=0;};
   const size_t CS=1<<20,FLUSH=1<<16;vector<TL> tls(nth);for(auto&t:tls){t.ob.resize(M);t.ck.assign(CS*K,0);t.ch.assign(CS,0);}
   bool failed=false;string failMsg;std::mutex failMu;
   auto flush=[&](TL&t,int bk){if(t.ob[bk].empty())return;std::lock_guard<std::mutex> g(cmu[bk]);if(fwrite(t.ob[bk].data(),1,t.ob[bk].size(),cf[bk])!=t.ob[bk].size()){std::lock_guard<std::mutex> g2(failMu);failed=true;failMsg="write failed on "+candPath(bk)+" (disk full?)";}t.written+=t.ob[bk].size()/K;t.ob[bk].clear();};
   for(int sb=0;sb<M&&!interrupted&&!failed;sb++){
    if(cnt[fd][sb]==0)continue;
    if(timer.expired()){interrupted=true;break;}
    vector<uint8_t> par;readAll(layerPath(fd,sb),par);const size_t np_=par.size()/K;const size_t nt=(np_+TASK_PARENTS-1)/TASK_PARENTS;
    atomic<size_t> nextTask{0};
    auto run=[&](int tid){TL&tl=tls[tid];thread_local vector<uint8_t> kb;kb.resize(K);
     for(size_t t;(t=nextTask++)<nt;){
      const size_t a=t*TASK_PARENTS,e=min(np_,a+TASK_PARENTS);
      for(size_t pi=a;pi<e;pi++){
       State st;pk.unpack(&par[pi*K],st);
       for(int i=0;i<b.n;i++){
        if(b.goalColor[st.p[i]]==b.balls[i].color)continue;
        for(int d=0;d<4;d++){
         for(int ph=0;ph<b.nPhases;ph++){
          bool rot=false;tl.tr++;int np=fastEnd(b,st,i,d,ph,rot);
          if(np>=0){
           State next=st;next.p[i]=np;
           int swi=b.switchAt[np];if(swi>=0)b.fireSwitch(swi,next);
           pk.pack(next,kb.data());const uint64_t h=hashBytes(kb.data(),K);
           const size_t slot=h&(CS-1);
           if(!(tl.ch[slot]==h&&!memcmp(&tl.ck[slot*K],kb.data(),K))){ // not a repeat of a recent candidate of this thread
            tl.ch[slot]=h;memcpy(&tl.ck[slot*K],kb.data(),K);
            const uint32_t o=rev.find(kb.data(),h);
            if(o!=Store::NONE){const int len=nd+rev.depthOf(o);if(len<bestD.load()){std::lock_guard<std::mutex> g(meetMu);if(len<bestD.load()){bestD=len;memcpy(meetKey.data(),kb.data(),K);meetDepth=nd;rMeetD=o;if(lim.verbose)LOG<<"candidate "<<len<<" moves (forward "<<nd<<", reverse "<<rev.depthOf(o)<<")\n";}}}
            const int bk=bucketOf(h);auto&ob=tl.ob[bk];ob.insert(ob.end(),kb.begin(),kb.begin()+K);if(ob.size()>=FLUSH)flush(tl,bk);
           }
          }
          if(!rot)break;
         }
        }
       }
      }
     }
    };
    {vector<thread> pool;for(int t=1;t<nth;t++)pool.emplace_back(run,t);run(0);for(auto&x:pool)x.join();}
    for(auto&t:tls)for(int bk=0;bk<M;bk++)flush(t,bk);
   }
   for(int bk=0;bk<M;bk++)if(cf[bk]){if(fclose(cf[bk])!=0){failed=true;failMsg="write failed on "+candPath(bk)+" (disk full?)";}}
   for(auto&t:tls){transitions+=t.tr;candidates+=t.written;}
   if(failed)throw runtime_error(failMsg);
   if(interrupted)break;
   // 2. deduplicate each bucket against all its earlier layers; the survivors are layer nd
   cnt.emplace_back(M,0);
   {atomic<int> nextB{0};auto work=[&]{
     for(int bk;(bk=nextB++)<M;){
      Store hist;hist.init(K);hist.threads=1;vector<uint8_t> data;
      for(int j=0;j<=fd;j++)if(cnt[j][bk]){readAll(layerPath(j,bk),data);for(size_t o=0;o<data.size();o+=K)hist.add(&data[o]);}
      vector<uint8_t> fresh;
      {FILE*f=fopen(candPath(bk).c_str(),"rb");if(!f)throw runtime_error("cannot read "+candPath(bk));
       vector<uint8_t> blk(K*(size_t)65536);size_t got;
       while((got=fread(blk.data(),K,65536,f))>0){for(size_t o=0;o<got*K;o+=K){const uint64_t h=hashBytes(&blk[o],K);if(hist.find(&blk[o],h)==Store::NONE){hist.add(&blk[o],h);fresh.insert(fresh.end(),&blk[o],&blk[o]+K);}}}
       fclose(f);std::error_code e2;fs::remove(candPath(bk),e2);}
      if(!fresh.empty())writeAll(layerPath(nd,bk),fresh);
      cnt[nd][bk]=fresh.size()/K;
     }};
    vector<thread> pool;std::mutex em;string emsg;bool bad=false;
    auto guarded=[&]{try{work();}catch(const std::exception&ex){std::lock_guard<std::mutex> g(em);bad=true;emsg=ex.what();}};
    for(int t=1;t<nth;t++)pool.emplace_back(guarded);
    guarded();for(auto&x:pool)x.join();if(bad)throw runtime_error(emsg);}
   uint64_t newTotal=0;for(int bk=0;bk<M;bk++)newTotal+=cnt[nd][bk];forwardStates+=newTotal;fd=nd;
   if(lim.verbose)LOG<<"forward depth "<<fd<<" (layer "<<newTotal<<", candidates written so far "<<candidates<<") reverse depth "<<rd<<" states "<<forwardStates+rev.size()<<" best "<<(bestD.load()==INT32_MAX?-1:bestD.load())<<" elapsed "<<timer.elapsed()<<"s\n";
  }
  best=bestD.load();
  out.states=rev.size()+forwardStates;out.bytes=rev.bytes();out.transitions=transitions;out.provenMoves=exhausted?0:fd+rd;
  if(best!=INT32_MAX&&best<=D){
   out.solved=true;out.depth=best;out.exhaustive=(certified||exhausted)&&!interrupted;
   if(lim.verbose)LOG<<"rebuilding route elapsed "<<timer.elapsed()<<"s\n";
   vector<Move> path;vector<uint8_t> cur(K),tmp(K);memcpy(cur.data(),meetKey.data(),K);Stats stats;uint64_t tr=0;
   for(int d=meetDepth;d>0;d--){
    vector<vector<uint8_t>> cand(M);
    forEachPred(cur.data(),tr,[&](const uint8_t*kb,uint64_t h){auto&v=cand[bucketOf(h)];v.insert(v.end(),kb,kb+K);});
    vector<uint8_t> parentKey;bool found=false;
    for(int bk=0;bk<M&&!found;bk++){
     if(cand[bk].empty()||cnt[d-1][bk]==0)continue;
     Store st;st.init(K);vector<uint8_t> data;readAll(layerPath(d-1,bk),data);for(size_t o=0;o<data.size();o+=K)st.add(&data[o]);
     for(size_t o=0;o<cand[bk].size()&&!found;o+=K)if(st.find(&cand[bk][o])!=Store::NONE){parentKey.assign(cand[bk].begin()+o,cand[bk].begin()+o+K);found=true;}
    }
    if(!found)throw runtime_error("internal error: route reconstruction failed");
    State ps;pk.unpack(parentKey.data(),ps);bool ok=false;
    successors(b,ps,stats,[&](Transition&& t){if(ok)return;pk.pack(t.s,tmp.data());if(!memcmp(tmp.data(),cur.data(),K)){ok=true;path.push_back(t.m);}});
    if(!ok)throw runtime_error("internal error: route reconstruction failed");
    cur=parentKey;
   }
   reverse(path.begin(),path.end());auto after=rebuildReverse(b,rev,pk,rMeetD);path.insert(path.end(),after.begin(),after.end());out.path=std::move(path);
   if(lim.verbose)LOG<<"route rebuilt elapsed "<<timer.elapsed()<<"s\n";
  }else if(best==INT32_MAX){if(exhausted)out.exhaustive=true;else if(certified)out.boundProved=true;}
  else out.boundProved=certified||exhausted;
  return out;
#endif
 }

 // ---- Split search (v0.24): the reverse set is built once and kept in memory; the forward search then runs separately from every distinct state at depth P ----
 // A shortest route of at least P moves passes through exactly one layer-P state, so the minimum over those roots of P + (distance of the root) is the answer. Each root run is a forward
 // BFS against the frozen reverse set, and its states are freed afterwards, so the memory peak is the reverse set plus ONE root's forward states. Roots are bounded by the best route so far.
 if(lim.splitDepth>0){
  const int P=lim.splitDepth;
  bool interrupted=buildReverse();
  // Phase B: forward layers up to depth P (against the reverse set), keeping them for the prefix routes.
  while(!interrupted&&!certified&&!exhausted&&fd<P){
   if(fEnd==fHead){exhausted=true;break;}
   expandLayer(fHead,fEnd,lim.threads,transitions,genF,[&](vector<uint8_t>&buf){return mergeInto(fwd,true,buf);},stop);
   if(early){certified=true;break;}
   if(limited||timer.expired()){interrupted=true;break;}
   fHead=fEnd;fd++;fEnd=fwd.size();fwd.closeLayer();
   if(lim.verbose)LOG<<"forward depth "<<fd<<" reverse depth "<<rd<<" states "<<fwd.size()+rev.size()<<" best "<<(best==INT32_MAX?-1:best)<<" elapsed "<<timer.elapsed()<<"s\n";
   {int need=min(best==INT32_MAX?INT32_MAX:best-1,D);if(need!=INT32_MAX&&(long long)fd+rd>=need){certified=true;break;}}
  }
  int gbest=INT32_MAX;vector<Move> gpath;uint64_t peakFwd=0,peakFwdBytes=0;bool allDone=false;int provenFwd=0;
  if(best!=INT32_MAX&&best<=D){gbest=best;gpath=rebuildForwardFast(fwd,fMeet);auto after=rebuildReverse(b,rev,pk,rMeet);gpath.insert(gpath.end(),after.begin(),after.end());}
  if(certified||exhausted){allDone=!interrupted;}
  else if(!interrupted){
   // Phase C: one forward search per root.
   Store pre=std::move(fwd);fwd.reset();fwd.init(K);
   const size_t r0=pre.bounds[P],r1=pre.bounds[P+1];const size_t N=r1-r0;
   if(lim.verbose)LOG<<"split: "<<N<<" roots at depth "<<P<<", reverse depth "<<rd<<" ("<<rev.size()<<" states), elapsed "<<timer.elapsed()<<"s\n";
   allDone=true;
   for(size_t ri=r0;ri<r1;ri++){
    const long long cap=min<long long>(D,gbest==INT32_MAX?(long long)INT32_MAX:(long long)gbest-1);
    if(cap!=INT32_MAX&&cap<P)continue; // this root cannot improve on the best route
    const int Dsave=D;D=cap==INT32_MAX?INT32_MAX:(int)(cap-P);
    fwd.reset();fwd.init(K);fwd.add(pre.key(ri));fwd.closeLayer();
    fd=0;fHead=0;fEnd=1;best=INT32_MAX;early=false;fMeet=0;rMeet=0;
    meetF(0);
    bool done=false;
    while(!timer.expired()&&!limited){
     {int need=min(best==INT32_MAX?INT32_MAX:best-1,D);if(need!=INT32_MAX&&(long long)fd+rd>=need){done=true;break;}}
     if(fEnd==fHead){done=true;break;} // this root cannot reach the goal
     expandLayer(fHead,fEnd,lim.threads,transitions,genF,[&](vector<uint8_t>&buf){return mergeInto(fwd,true,buf);},stop);
     if(early){done=true;break;}
     if(limited)break;
     fHead=fEnd;fd++;fEnd=fwd.size();fwd.closeLayer();
     if(lim.verbose)LOG<<"root "<<(ri-r0+1)<<"/"<<N<<" forward depth "<<fd<<" states "<<fwd.size()<<" best "<<(gbest==INT32_MAX?-1:gbest)<<" elapsed "<<timer.elapsed()<<"s\n";
    }
    peakFwd=max<uint64_t>(peakFwd,fwd.size());peakFwdBytes=max<uint64_t>(peakFwdBytes,fwd.bytes());
    if(!done){allDone=false;provenFwd=(ri+1<r1)?0:fd;break;} // interrupted: the unstarted roots are only known to need more than the reverse depth
    if(best!=INT32_MAX&&best<=D){
     gbest=P+best;gpath=rebuildForwardFast(pre,(uint32_t)ri);
     auto mid=rebuildForwardFast(fwd,fMeet);gpath.insert(gpath.end(),mid.begin(),mid.end());
     auto after=rebuildReverse(b,rev,pk,rMeet);gpath.insert(gpath.end(),after.begin(),after.end());
    }
    D=Dsave;
    if(lim.verbose)LOG<<"root "<<(ri-r0+1)<<"/"<<N<<" done: depth "<<fd<<" states "<<fwd.size()<<" best "<<(gbest==INT32_MAX?-1:gbest)<<" elapsed "<<timer.elapsed()<<"s\n";
   }
   D=lim.maxDepth>0?lim.maxDepth:INT32_MAX;
   fwd.reset();
  }
  out.states=rev.size()+peakFwd+fwd.size();out.bytes=rev.bytes()+peakFwdBytes;out.transitions=transitions;
  out.provenMoves=allDone?0:(interrupted?fd+rd:P+rd+provenFwd);
  if(gbest!=INT32_MAX&&gbest<=D){out.solved=true;out.depth=gbest;out.exhaustive=allDone;out.path=std::move(gpath);}
  else if(allDone){if(D==INT32_MAX)out.exhaustive=true;else out.boundProved=true;}
  return out;
 }
 while(!timer.expired()&&!limited){
  const size_t fSize=fEnd-fHead,rSize=rEnd-rHead;
  if(fSize==0||rSize==0){exhausted=true;break;} // one side has enumerated everything it can reach
  if(fSize<=rSize){ // expand the whole forward layer of depth fd
   expandLayer(fHead,fEnd,lim.threads,transitions,genF,[&](vector<uint8_t>&buf){return mergeInto(fwd,true,buf);},stop);
   if(early){certified=true;break;}
   if(limited)break;
   fHead=fEnd;fd++;fEnd=fwd.size();fwd.closeLayer();
  }else{ // expand the whole reverse layer of depth rd
   expandLayer(rHead,rEnd,lim.threads,transitions,genR,[&](vector<uint8_t>&buf){return mergeInto(rev,false,buf);},stop);
   if(early){certified=true;break;}
   if(limited)break;
   rHead=rEnd;rd++;rEnd=rev.size();rev.closeLayer();
  }
  if(lim.verbose)LOG<<"forward depth "<<fd<<" reverse depth "<<rd<<" states "<<fwd.size()+rev.size()<<" best "<<(best==INT32_MAX?-1:best)<<" elapsed "<<timer.elapsed()<<"s\n";
  {int need=min(best==INT32_MAX?INT32_MAX:best-1,D);if(need!=INT32_MAX&&(long long)fd+rd>=need){certified=true;break;}}
 }
 out.states=fwd.size()+rev.size();out.bytes=fwd.bytes()+rev.bytes();out.transitions=transitions;out.provenMoves=exhausted?0:fd+rd;
 // v0.28: minimum-group route. The completed layers are forward 0..fd and reverse 0..rd with best == fd+rd+1, so every route of `best` moves crosses from a state of
 // forward layer fd to a state of reverse layer rd by one move (a bridge). The states on some optimal route are collected from the bridges (backwards through the forward
 // layers by predecessors, forwards through the reverse layers by moves) and handed to minGroupRoute.
 auto groupRouteBi=[&](vector<Move>&route,int&groups)->bool{
  const size_t cap=lim.groupCap?lim.groupCap:SIZE_MAX;const int th=lim.threads;
  const size_t fLo=fwd.bounds[fd],fHi=fwd.bounds[fd+1],rLo=rev.bounds[rd],rHi=rev.bounds[rd+1];
  struct Pair{uint32_t f,r;};vector<vector<Pair>> parts(th);
  if(fHi-fLo<=rHi-rLo){
   parallelRange(fHi-fLo,th,[&](size_t a,size_t e,int tid){State st;vector<uint8_t> kb(K);
    for(size_t x=fLo+a;x<fLo+e;x++){pk.unpack(fwd.key(x),st);
     fastSuccessors(b,st,[&](const State&nx,int,const Move&){pk.pack(nx,kb.data());const uint32_t ri=rev.find(kb.data());if(ri!=Store::NONE&&ri>=rLo&&ri<rHi)parts[tid].push_back({(uint32_t)x,ri});});}});
  }else{
   parallelRange(rHi-rLo,th,[&](size_t a,size_t e,int tid){uint64_t tr=0;
    for(size_t x=rLo+a;x<rLo+e;x++)forEachPred(rev.key(x),tr,[&](const uint8_t*kb,uint64_t h){const uint32_t fi=fwd.find(kb,h);if(fi!=Store::NONE&&fi>=fLo&&fi<fHi)parts[tid].push_back({fi,(uint32_t)x});});});
  }
  auto uniq=[](vector<uint32_t>&v){sort(v.begin(),v.end());v.erase(unique(v.begin(),v.end()),v.end());};
  vector<uint32_t> bf,br;for(auto&p:parts){for(const Pair&q:p){bf.push_back(q.f);br.push_back(q.r);}p.clear();p.shrink_to_fit();}
  uniq(bf);uniq(br);if(bf.empty()||br.empty())return false;
  vector<vector<uint32_t>> gf(fd+1),gr(rd+1);gf[fd]=bf;gr[rd]=br;size_t total=bf.size()+br.size();
  auto gather=[&](vector<vector<uint32_t>>&pt,vector<uint32_t>&dst){for(auto&v:pt){dst.insert(dst.end(),v.begin(),v.end());v.clear();v.shrink_to_fit();}uniq(dst);};
  for(int d=fd;d>=1;d--){ // predecessors inside the previous forward layer
   if(timer.expired())return false;
   vector<vector<uint32_t>> pt(th);const size_t lo=fwd.bounds[d-1],hi=fwd.bounds[d];
   parallelRange(gf[d].size(),th,[&](size_t a,size_t e,int tid){uint64_t tr=0;for(size_t x=a;x<e;x++)forEachPred(fwd.key(gf[d][x]),tr,[&](const uint8_t*kb,uint64_t h){const uint32_t j=fwd.find(kb,h);if(j!=Store::NONE&&j>=lo&&j<hi)pt[tid].push_back(j);});});
   gather(pt,gf[d-1]);total+=gf[d-1].size();if(total>cap){LOG<<"minimum-group pass skipped: the optimal-route graph exceeds --group-cap "<<lim.groupCap<<" states\n";return false;}
  }
  for(int r=rd;r>=1;r--){ // moves into the next reverse layer
   if(timer.expired())return false;
   vector<vector<uint32_t>> pt(th);const size_t lo=rev.bounds[r-1],hi=rev.bounds[r];
   parallelRange(gr[r].size(),th,[&](size_t a,size_t e,int tid){State st;vector<uint8_t> kb(K);for(size_t x=a;x<e;x++){pk.unpack(rev.key(gr[r][x]),st);
    fastSuccessors(b,st,[&](const State&nx,int,const Move&){pk.pack(nx,kb.data());const uint32_t j=rev.find(kb.data());if(j!=Store::NONE&&j>=lo&&j<hi)pt[tid].push_back(j);});}});
   gather(pt,gr[r-1]);total+=gr[r-1].size();if(total>cap){LOG<<"minimum-group pass skipped: the optimal-route graph exceeds --group-cap "<<lim.groupCap<<" states\n";return false;}
  }
  vector<GLayer> L(best+1);vector<uint8_t> flat;
  for(int k=0;k<=fd;k++){flat.clear();for(uint32_t x:gf[k])flat.insert(flat.end(),fwd.key(x),fwd.key(x)+K);L[k].assign(K,flat);}
  for(int r=rd;r>=0;r--){flat.clear();for(uint32_t x:gr[r])flat.insert(flat.end(),rev.key(x),rev.key(x)+K);L[best-r].assign(K,flat);}
  if(lim.verbose)LOG<<"minimum-group pass: "<<total<<" states on optimal routes (of "<<fwd.size()+rev.size()<<" searched) elapsed "<<timer.elapsed()<<"s\n";
  GSucc succ=[&](const State&s,const function<void(const State&,int,const Move&)>&emit){fastSuccessors(b,s,emit);};
  if(!minGroupRoute(b,pk,L,succ,th,timer,route,groups)){LOG<<"minimum-group pass abandoned: time limit\n";return false;}
  if(lim.difficulty)try{out.decisionDensity=decisionDensity(pk,L,succ,timer);}catch(const bad_alloc&){/* preserve the optimal route */}
  if(groupSelfCheck())verifyGroupDP(b,pk,L,succ);
  return true;
 };
 if(best!=INT32_MAX&&best<=D){
  out.solved=true;out.depth=best;out.exhaustive=certified||exhausted;vector<Move> before,after;
  vector<Move> gp;int gg=0;
  if(certified&&!exhausted&&lim.minGroups&&b.n<=32&&best>=2&&best==fd+rd+1&&groupRouteBi(gp,gg)){out.path=std::move(gp);out.groupsOptimal=true;}
  else{
  if(lim.verbose)LOG<<"rebuilding route elapsed "<<timer.elapsed()<<"s\n";
  before=rebuildForwardFast(fwd,fMeet);after=rebuildReverse(b,rev,pk,rMeet);
  if(lim.verbose)LOG<<"route rebuilt elapsed "<<timer.elapsed()<<"s\n";
  out.path=std::move(before);out.path.insert(out.path.end(),after.begin(),after.end());
  }
 }else if(best==INT32_MAX){if(exhausted)out.exhaustive=true;else if(certified)out.boundProved=true;}
 else out.boundProved=certified||exhausted;
 return out;
}
// ---- Beam search (SOLVER-014): heuristic upper bound for boards too large for the exact searches ----
// Layer by layer (one layer = one more move) only the `width` best states are kept, ranked by a distance heuristic.
// It finds good routes quickly but NEVER certifies optimality: the result is always "SOLUTION FOUND (optimality not certified)".
// Heuristic: for every unlocked ball the number of moves a lone ball (ignoring all other balls) needs to reach each free goal of
// its color, minimised over the assignment of balls to goals (exact for up to 4 balls per color, greedy beyond); plus the hex
// score collected so far. It is inadmissible (other balls can act as stoppers), which is fine for an upper bound.
struct HashSet64{
 vector<uint64_t> t;size_t n=0;HashSet64():t(1<<16,0){}
 static uint64_t norm(uint64_t k){return k|1;}
 void grow(){vector<uint64_t> o;o.swap(t);t.assign(o.size()*2,0);for(auto k:o)if(k){size_t i=(k>>1)&(t.size()-1);while(t[i])i=(i+1)&(t.size()-1);t[i]=k;}}
 bool has(uint64_t k)const{k=norm(k);size_t i=(k>>1)&(t.size()-1);while(t[i]){if(t[i]==k)return true;i=(i+1)&(t.size()-1);}return false;}
 bool insert(uint64_t k){k=norm(k);if((n+1)*2>t.size())grow();size_t i=(k>>1)&(t.size()-1);while(t[i]){if(t[i]==k)return false;i=(i+1)&(t.size()-1);}t[i]=k;n++;return true;}
 uint64_t bytes()const{return t.size()*8;}
};
struct BeamHeuristic{
 const Board&b;int penalty=20;vector<int> goalCell,goalCol;vector<vector<int>> dist;vector<int> goalsOfColor[4],ballsOfColor[4];
 // All cells where a lone ball stops after sliding from `start` in direction h0 (rotating arrows branch in every direction).
 void lone(int start,int h0,int color,vector<int>&out)const{
  struct Fr{int p,h,steps;bool entered;};vector<Fr> st{{start,h0,0,false}};const int cap=4*b.w*b.h+16;
  while(!st.empty()){
   Fr f=st.back();st.pop_back();int p=f.p,h=f.h;bool entered=f.entered,stopped=false;
   for(int steps=f.steps;steps<cap;steps++){
    int np,nh=h,hp=b.hop[p*4+h];
    if(hp>=0){np=hp>>2;nh=hp&3;}else{int x=p%b.w+dx[h],y=p/b.w+dy[h];if(!b.inside(x,y)){stopped=true;break;}np=b.at(x,y);}
    if(b.fixed[np]){stopped=true;break;}
    int gi=b.gateAt[np];if(gi>=0&&b.gateInit[gi]){stopped=true;break;}
    entered=true;p=np;h=nh;
    int ai=b.arrowAt[p];if(ai>=0){auto a=b.arrows[ai];if(a.rotating){for(int q=1;q<4;q++)st.push_back({p,q,steps+1,true});h=0;}else h=a.dir;}
    int ti=b.teleAt[p];if(ti>=0&&b.teleInit[ti]&&(b.teleports[ti].color==4||b.teleports[ti].color==color)){int ex=b.teleExit[ti][color];if(ex<0||!b.teleInit[ex]){stopped=true;break;}p=b.teleports[ex].p;}
   }
   if(stopped&&entered)out.push_back(p);
  }
 }
 explicit BeamHeuristic(const Board&bd,int pen):b(bd),penalty(pen){
  int N=b.w*b.h;for(int g:b.goals){goalCell.push_back(g%MAX_CELLS);goalCol.push_back(g/MAX_CELLS);}
  for(int g=0;g<(int)goalCell.size();g++)goalsOfColor[goalCol[g]].push_back(g);
  for(int i=0;i<b.n;i++)ballsOfColor[b.balls[i].color].push_back(i);
  vector<vector<int>> rev[4];
  for(int c=0;c<4;c++){rev[c].assign(N,{});for(int p=0;p<N;p++)if(!b.fixed[p])for(int d=0;d<4;d++){vector<int> ends;lone(p,d,c,ends);for(int e:ends)if(e!=p)rev[c][e].push_back(p);}}
  dist.assign(goalCell.size(),vector<int>(N,penalty));
  for(int g=0;g<(int)goalCell.size();g++){auto&D=dist[g];D[goalCell[g]]=0;deque<int> q{goalCell[g]};while(!q.empty()){int t=q.front();q.pop_front();for(int c:rev[goalCol[g]][t])if(D[c]==penalty&&c!=goalCell[g]){D[c]=D[t]+1;q.push_back(c);}}}
 }
 bool dynamic=false;vector<vector<int>> dyn;vector<uint8_t> occ;vector<int> bq; // dyn[ball][cell]: moves for that ball with the other balls fixed where they stand now
 int slideState(const State&s,int color,int p,int h)const{ // where a ball of `color` stops sliding from p in direction h, other balls = occ; -1 if it cannot move or loops
  const int cap=4*b.w*b.h+8;bool entered=false;
  for(int st=0;st<cap;st++){
   int np,nh=h,hp=b.hop[p*4+h];
   if(hp>=0){np=hp>>2;nh=hp&3;}else{int x=p%b.w+dx[h],y=p/b.w+dy[h];if(!b.inside(x,y))return entered?p:-1;np=b.at(x,y);}
   if(b.fixed[np]||occ[np])return entered?p:-1;
   int gi=b.gateAt[np];if(gi>=0&&s.gate[gi])return entered?p:-1;
   entered=true;p=np;h=nh;
   int ai=b.arrowAt[p];if(ai>=0)h=b.arrows[ai].dir;
   int ti=b.teleAt[p];if(ti>=0&&s.tele[ti]&&(b.teleports[ti].color==4||b.teleports[ti].color==color)){int ei=b.teleExit[ti][color];if(ei<0||!s.tele[ei])return p;int ex=b.teleports[ei].p;if(occ[ex])return p;p=ex;}
  }
  return -1;
 }
 void dynBFS(const State&s,int i){
  auto&D=dyn[i];fill(D.begin(),D.end(),1000);vector<int>&q=bq;q.assign(1,s.p[i]);D[s.p[i]]=0;
  for(size_t qi=0;qi<q.size();qi++){int c=q[qi];for(int d=0;d<4;d++){int t=slideState(s,b.balls[i].color,c,d);if(t>=0&&D[t]>D[c]+1){D[t]=D[c]+1;q.push_back(t);}}}
 }
 int D(const State&s,int g,int ball)const{ // lone-ball distance, lowered where the current positions of other balls make it shorter
  int st=dist[g][s.p[ball]];if(!dynamic)return st;int dy=dyn[ball][goalCell[g]];return dy<st?dy:st;
 }
 int rec(const State&s,const int*bp,int k,const int*gs,int m,int i,unsigned used)const{
  if(i==k)return 0;
  int best=INT32_MAX/2;
  for(int j=0;j<m;j++)if(!(used>>j&1))best=min(best,D(s,gs[j],bp[i])+rec(s,bp,k,gs,m,i+1,used|1u<<j));
  return best;
 }
 int eval(const State&s){
  int h=0;
  if(dynamic){occ.assign(b.w*b.h,0);for(int i=0;i<b.n;i++)occ[s.p[i]]=1;for(int i=0;i<b.n;i++)if(b.goalColor[s.p[i]]!=b.balls[i].color){occ[s.p[i]]=0;dynBFS(s,i);occ[s.p[i]]=1;}}
  for(int c=0;c<4;c++){
   if(ballsOfColor[c].empty())continue;
   int bp[128],k=0,gs[128],m=0;
   for(int g:goalsOfColor[c]){bool filled=false;for(int i:ballsOfColor[c])if(s.p[i]==goalCell[g])filled=true;if(!filled)gs[m++]=g;}
   for(int i:ballsOfColor[c])if(b.goalColor[s.p[i]]!=c)bp[k++]=i;
   if(k==0)continue;
   if(k<=4&&m<=12&&m>=k)h+=rec(s,bp,k,gs,m,0,0);
   else{unsigned used=0;for(int i=0;i<k;i++){int bj=-1,bd=INT32_MAX;for(int j=0;j<m&&j<32;j++)if(!(used>>j&1)&&D(s,gs[j],bp[i])<bd){bd=D(s,gs[j],bp[i]);bj=j;}if(bj>=0){used|=1u<<bj;h+=bd;}else h+=penalty;}}
  }
  return h;
 }
};
SearchResult beamSearch(const Board&b,const Limits&lim,ClockLimit&timer,const Packer&pk){
 SearchResult out;out.algorithm="beam search (width "+to_string(lim.beamWidth)+(lim.beamDynamic?", dynamic heuristic":"")+")";
 const size_t W=lim.beamWidth,K=pk.K;
 // Static boards (no switches, no rotating arrows) use an allocation-free move generator; others fall back to successors().
 const bool fast=b.switches.empty(); // allocation-free generator (tunnels, rotating arrows and hexes supported)
 BeamHeuristic H(b,20);
 if(lim.beamDynamic){if(fast&&b.nPhases==1){H.dynamic=true;H.dyn.assign(b.n,vector<int>(b.w*b.h,1000));}else if(lim.verbose)LOG<<"note: --beam-heuristic dynamic needs a board without switches and rotating arrows; using static\n";}
 long long totalNeg=0;for(auto&h:b.hexes)if(h.value<0)totalNeg+=h.value;
 struct Layer{vector<uint8_t> key;vector<uint32_t> parent;vector<uint16_t> source;vector<uint8_t> color,dir,phase;size_t size()const{return parent.size();}};
 vector<Layer> layers(1);
 {State s0=initial(b);if(complete(b,s0)){out.solved=true;out.depth=0;return out;}
  layers[0].key.resize(K);pk.pack(s0,layers[0].key.data());layers[0].parent.push_back(0);layers[0].source.push_back(0);layers[0].color.push_back(0);layers[0].dir.push_back(0);layers[0].phase.push_back(0);}
 HashSet64 seen;seen.insert(hashBytes(layers[0].key.data(),K));
 mt19937_64 rng(lim.seed);
 struct Meta{int sc;uint32_t parent;uint16_t source;uint8_t color,dir,phase;};
 long long bestScore=LLONG_MAX;int bestDepth=-1;uint32_t bestParent=0;Move bestMove;
 const int maxLayers=lim.maxDepth>0?lim.maxDepth:(b.hexes.empty()?1000:200);
 uint64_t transitions=0,layerBytes=K+16;bool limited=false;
 // Certification: without hexes the score is the move count, so layer by layer the beam is a plain BFS until the width first drops a state.
 // dropped = some layer before the current one was incomplete; droppedNow = the layer being generated lost states.
 bool dropped=false,droppedNow=false,exhausted=false;int firstDrop=-1;
 vector<uint8_t> ckey,buf(K);vector<Meta> cm;
 vector<uint8_t> occ(b.w*b.h,0);vector<int> touched;
 for(int depth=0;depth<maxLayers&&!limited;depth++){
  const Layer cur=std::move(layers[depth]); // the layer is only read here; its path data is restored below
  ckey.clear();cm.clear();droppedNow=false;HashSet64 local;
  auto prune=[&](size_t keep){ // keep the `keep` best candidates
   vector<uint32_t> order(cm.size());iota(order.begin(),order.end(),0);
   nth_element(order.begin(),order.begin()+keep,order.end(),[&](uint32_t x,uint32_t y){return cm[x].sc<cm[y].sc;});order.resize(keep);sort(order.begin(),order.end());
   if(cm.size()>keep){droppedNow=true;if(firstDrop<0)firstDrop=depth;}
   vector<uint8_t> nk;nk.reserve(keep*K);vector<Meta> nm;nm.reserve(keep);
   for(uint32_t i:order){nk.insert(nk.end(),ckey.begin()+(size_t)i*K,ckey.begin()+(size_t)(i+1)*K);nm.push_back(cm[i]);}
   ckey.swap(nk);cm.swap(nm);
  };
  auto consider=[&](const State&c,uint32_t parent,int source,int color,int dir,int phase){
   transitions++;
   if(complete(b,c)){long long sc=scoreHex(b,c,depth+1);if(sc<bestScore){bestScore=sc;bestDepth=depth+1;bestParent=parent;bestMove=Move();bestMove.source=source;bestMove.color=color;bestMove.dir=dir;bestMove.phase=phase;}return;}
   pk.pack(c,buf.data());uint64_t hk=hashBytes(buf.data(),K);
   if(seen.has(hk)||!local.insert(hk))return;
   cm.push_back({(H.eval(c)+scoreHex(b,c,0))*16+(int)(rng()&15),parent,(uint16_t)source,(uint8_t)color,(uint8_t)dir,(uint8_t)phase});ckey.insert(ckey.end(),buf.begin(),buf.end());
   if(cm.size()>=3*W+1024)prune(W);
  };
  State ps,scratch;
  for(size_t ni=0;ni<cur.size()&&!limited;ni++){
   if((ni&255)==0&&(timer.expired()||(lim.maxBytes&&seen.bytes()+layerBytes>lim.maxBytes))){limited=true;break;}
   pk.unpack(&cur.key[ni*K],ps);
   if(!fast){Stats st;successors(b,ps,st,[&](Transition&&t){consider(t.s,(uint32_t)ni,t.m.source,t.m.color,t.m.dir,t.m.phase);});continue;}
   fill(occ.begin(),occ.end(),0);for(int i=0;i<b.n;i++)occ[ps.p[i]]=1;scratch=ps;
   for(int i=0;i<b.n;i++){
    if(b.goalColor[ps.p[i]]==b.balls[i].color)continue;
    occ[ps.p[i]]=0;
    for(int d=0;d<4;d++){
     for(int ph=0;ph<b.nPhases;ph++){
      int p=ps.p[i],h=d;bool entered=false,stopped=false,rot=false;touched.clear();const int cap=4*b.w*b.h+8;
      for(int steps=0;steps<cap;steps++){
       int np,nh=h,hp=b.hop[p*4+h];
       if(hp>=0){np=hp>>2;nh=hp&3;}else{int x=p%b.w+dx[h],y=p/b.w+dy[h];if(!b.inside(x,y)){stopped=true;break;}np=b.at(x,y);}
       if(b.fixed[np]||occ[np]){stopped=true;break;}
       int gi=b.gateAt[np];if(gi>=0&&ps.gate[gi]){stopped=true;break;}
       entered=true;p=np;h=nh;
       int hi=b.hexAt[p];if(hi>=0&&!scratch.hex[hi]){scratch.hex[hi]=1;touched.push_back(hi);}
       int ai=b.arrowAt[p];if(ai>=0){if(b.arrows[ai].rotating)rot=true;h=b.arrowDir(ai,ph);}
       int ti=b.teleAt[p];if(ti>=0&&ps.tele[ti]&&(b.teleports[ti].color==4||b.teleports[ti].color==b.balls[i].color)){int ei=b.teleExit[ti][b.balls[i].color];if(ei<0||!ps.tele[ei]){stopped=true;break;}int ex=b.teleports[ei].p;if(occ[ex]){stopped=true;break;}p=ex;}
      }
      if(stopped&&entered){scratch.p[i]=p;consider(scratch,(uint32_t)ni,ps.p[i],b.balls[i].color,d,ph);scratch.p[i]=ps.p[i];}
      for(int hi:touched)scratch.hex[hi]=0;
      if(!rot)break; // a move that meets no rotating arrow is the same for every phase (loops without one are too)
     }
    }
    occ[ps.p[i]]=1;
   }
  }
  layers[depth]=cur;
  if(limited)break;
  if(bestDepth>=0&&(b.hexes.empty()||depth+2+totalNeg>=bestScore))break; // no later layer can beat the best route
  if(cm.empty()){exhausted=true;break;}
  if(cm.size()>W)prune(W);
  if(droppedNow)dropped=true; // layer depth+1 is incomplete
  Layer nl;nl.key=ckey;for(size_t i=0;i<cm.size();i++){nl.parent.push_back(cm[i].parent);nl.source.push_back(cm[i].source);nl.color.push_back(cm[i].color);nl.dir.push_back(cm[i].dir);nl.phase.push_back(cm[i].phase);seen.insert(hashBytes(&nl.key[i*K],K));}
  layerBytes+=nl.size()*(K+9);
  if(lim.verbose){int best=INT32_MAX;for(auto&m:cm)best=min(best,m.sc>>4);LOG<<"beam depth "<<depth+1<<" kept "<<nl.size()<<" best rank "<<best<<" elapsed "<<timer.elapsed()<<"s\n";}
  layers.push_back(std::move(nl));
 }
 out.states=seen.n;out.transitions=transitions;out.bytes=seen.bytes()+layerBytes;
 // A solution found while generating layer D is optimal when layers 0..D-1 are complete (nothing dropped before; hex-free boards only).
 // `dropped` is updated after each layer's best-route check, so at the break it still describes only the layers before the current one.
 const bool noHex=b.hexes.empty();
 if(bestDepth>=0){
  out.solved=true;out.exhaustive=noHex&&!dropped;out.depth=bestDepth;vector<Move> rv{bestMove};uint32_t at=bestParent;
  for(int d=bestDepth-1;d>=1;d--){Move m;m.source=layers[d].source[at];m.color=layers[d].color[at];m.dir=layers[d].dir[at];m.phase=layers[d].phase[at];rv.push_back(m);at=layers[d].parent[at];}
  reverse(rv.begin(),rv.end());out.path=std::move(rv);
 }else if(!limited&&!dropped&&!droppedNow){
  if(exhausted)out.exhaustive=true; // the whole reachable space was enumerated without dropping anything: unsolvable
  else if(noHex&&lim.maxDepth>0)out.boundProved=true; // all layers up to the depth limit were complete
 }
 if(noHex&&!out.exhaustive&&firstDrop>=0&&!(bestDepth>=0&&bestDepth<=firstDrop+1))out.provenMoves=firstDrop+1; // layers 0..firstDrop were complete: no route of at most firstDrop+1 moves
 return out;
}
// Convert source-position moves to the specific, stable IDs of the original labeled balls.
struct LabeledMove{int ball,dir;string choices,label;}; // choices: annotation letters, e.g. "ur" for (->ur)
vector<LabeledMove> labelAndVerify(const Board&b,const vector<Move>& path,int& finalScore){
 State st=initial(b);vector<int> labeledPositions;for(auto x:b.balls)labeledPositions.push_back(x.p);
 vector<LabeledMove> result;int depth=0;
 for(const Move &m:path){
  int bi=-1;for(int i=0;i<b.n;i++)if(b.balls[i].color==m.color&&labeledPositions[i]==m.source){bi=i;break;}
  if(bi<0)throw runtime_error("internal route error: missing source ball");
  // Label relative to the position before the move: the color letter alone if it is the only unlocked ball of its color, else letter + rank by cell among them (v0.26).
  int same=0,rank=0;for(int j=0;j<b.n;j++){if(b.balls[j].color!=b.balls[bi].color)continue;bool locked=false;for(int v:b.goals)if(v/MAX_CELLS==b.balls[j].color&&v%MAX_CELLS==st.p[j])locked=true;if(locked)continue;same++;if(st.p[j]<=st.p[bi])rank++;}
  string label(1,COLORS[b.balls[bi].color]);if(same>1)label+=to_string(rank);
  State next;int delta=0;string ann;
  int status=simulate(b,st,bi,m.dir,m.phase,next,delta,ann);
  if(status!=1)throw runtime_error("internal route error: illegal move");
  labeledPositions[bi]=next.p[bi];st=std::move(next);depth++;
  result.push_back({bi,m.dir,ann,label});
 }
 finalScore=scoreHex(b,st,depth);
 if(!complete(b,st))throw runtime_error("internal route error: unfinished");
 return result;
}
string formatMoves(const Board&,const vector<LabeledMove>& path){string out;int last=-1;for(const auto& m:path){if(last!=m.ball){out+=m.label;last=m.ball;}out+=DIR[m.dir];if(!m.choices.empty())out+="(->"+m.choices+")";}return out;}
// ---- K4 board code (see K4.md): canonical alphanumeric text; board data only (no id, title or solution) ----
static const string K4_N62="0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",K4_LETTERS="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
static const int K4_HEX[8]={-20,-15,-10,-5,5,10,15,20};
static int k4Perimeter(int w,int h,int x,int y,int side){return side==1?x-1:side==3?w+(y-1):side==0?w+h+(w-x):2*w+h+(h-y);} // x,y 1-based; sides 0..3 = u,d,l,r
static void k4FromPerimeter(int w,int h,int i,int&x,int&y,int&side){if(i<w){x=i+1;y=1;side=1;}else if(i<w+h){x=w;y=i-w+1;side=3;}else if(i<2*w+h){x=w-(i-w-h);y=h;side=0;}else{x=1;y=h-(i-2*w-h);side=2;}}
string codeK4(const Board&b){
 const int w=b.w,h=b.h,total=w*h;
 if(w>15||h>15)throw runtime_error("K4: boards are limited to 15 x 15 cells");
 if(b.balls.size()>61)throw runtime_error("K4: at most 61 balls");
 vector<int> sym(total,-1),gapDir(total,-1);vector<char> isWall(total,0);
 for(int p:b.wall){isWall[p]=1;sym[p]=0;}
 for(int g:b.goals)sym[g%MAX_CELLS]=14+g/MAX_CELLS;
 for(auto&a:b.arrows)sym[a.p]=a.rotating?31+a.type*4+a.dir:10+a.dir;
 for(auto&g:b.gates)sym[g.p]=18+(g.active?1:0);
 for(auto&s:b.switches)sym[s.p]=20;
 for(auto&t:b.teleports)sym[t.p]=21+t.color*2+(t.active?0:1);
 for(auto&x:b.hexes){int k=-1;for(int i=0;i<8;i++)if(K4_HEX[i]==x.value)k=i;if(k<0)throw runtime_error("K4: hexagon value not in +-5/10/15/20");sym[x.p]=43+k;}
 if(b.tunnels.size()>31)throw runtime_error("K4: at most 31 tunnel pairs");
 struct E{bool edge;int order,pair;};vector<E> ends;
 for(int t=0;t<(int)b.tunnels.size();t++){const Tunnel&tn=b.tunnels[t];int cells[2]={tn.pa,tn.pb},sides[2]={tn.sa,tn.sb};
  for(int k=0;k<2;k++){int x=cells[k]%w,y=cells[k]/w,nx=x+dx[sides[k]],ny=y+dy[sides[k]];
   if(nx<0||nx>=w||ny<0||ny>=h){ends.push_back({true,k4Perimeter(w,h,x+1,y+1,sides[k]),t});continue;}
   int c=ny*w+nx;if(!isWall[c])throw runtime_error("K4: a tunnel opening must face a wall cell or the board edge");
   if(gapDir[c]>=0)throw runtime_error("K4: a wall cell carries more than one tunnel opening");
   gapDir[c]=sides[k];ends.push_back({false,c,t});}}
 sort(ends.begin(),ends.end(),[](const E&a,const E&z){return a.edge!=z.edge?a.edge<z.edge:a.order<z.order;});
 vector<int> firstOf(b.tunnels.size(),-1),partner(ends.size(),-1);
 for(int i=0;i<(int)ends.size();i++){int&f=firstOf[ends[i].pair];if(f>=0){partner[i]=f;partner[f]=i;}else f=i;}
 string grid;int floorRun=0,wallRun=0;
 auto flushFloor=[&]{if(floorRun)grid+=to_string(floorRun);floorRun=0;};
 auto flushWall=[&]{if(wallRun){grid+=string(wallRun/6,K4_LETTERS[5]);if(wallRun%6)grid+=K4_LETTERS[wallRun%6-1];}wallRun=0;};
 for(int i=0;i<total;i++){
  if(isWall[i]&&gapDir[i]<0){flushFloor();wallRun++;continue;}
  flushWall();
  if(isWall[i]){flushFloor();grid+=K4_LETTERS[6+gapDir[i]];}
  else if(sym[i]<0)floorRun++;else{flushFloor();grid+=K4_LETTERS[sym[i]];}
 }
 flushFloor();flushWall();
 string out="K4.";out+=K4_N62[w];out+=K4_N62[h];out+=K4_N62[b.wallColor<0?0:b.wallColor==0?1:b.wallColor==1?2:throw runtime_error("K4: wall color must be blue, red or green")];out+=grid;
 vector<int> edges;for(auto&e:ends)if(e.edge)edges.push_back(e.order);
 out+=K4_N62[edges.size()];for(int i:edges)out+=K4_N62[i];
 vector<int> un(ends.size());for(int i=0;i<(int)un.size();i++)un[i]=i;
 while(un.size()>2){vector<int> rest(un.begin()+1,un.end());int j=(int)(find(rest.begin(),rest.end(),partner[un[0]])-rest.begin());out+=K4_N62[j];rest.erase(rest.begin()+j);un=rest;}
 if(!b.switches.empty()){
  unordered_map<string,int> gateIdx,teleIdx;for(int i=0;i<(int)b.gates.size();i++)gateIdx[b.gates[i].id]=i;for(int i=0;i<(int)b.teleports.size();i++)teleIdx[b.teleports[i].id]=i;
  map<vector<string>,int> groupOf;vector<int> swGroup;unordered_map<string,int> member;
  for(auto&s:b.switches){if(s.controls.empty())throw runtime_error("K4: a switch controls nothing");vector<string> key=s.controls;sort(key.begin(),key.end());
   if(!groupOf.count(key)){if(groupOf.size()>=61)throw runtime_error("K4: at most 61 switch groups");int g=(int)groupOf.size()+1;groupOf[key]=g;for(auto&id:key){if(member.count(id))throw runtime_error("K4: switch control lists must be identical or disjoint");member[id]=g;}}
   swGroup.push_back(groupOf[key]);}
  vector<int> gateGroup,teleGroup;
  for(auto&g:b.gates){auto it=member.find(g.id);if(it==member.end())throw runtime_error("K4: a gate is not controlled by any switch");gateGroup.push_back(it->second);}
  for(auto&t:b.teleports){auto it=member.find(t.id);if(it==member.end()){if(!t.active)throw runtime_error("K4: an inactive teleport is not controlled by any switch");teleGroup.push_back(0);}else teleGroup.push_back(it->second);}
  int groups=(int)groupOf.size();out+=K4_N62[groups];
  if(groups>1){for(int g:swGroup)out+=K4_N62[g];for(int g:gateGroup)out+=K4_N62[g];}
  for(int g:teleGroup)out+=K4_N62[g];
 }else if(!b.gates.empty())throw runtime_error("K4: gates need at least one switch");
 else for(auto&t:b.teleports)if(!t.active)throw runtime_error("K4: inactive teleports need a switch");
 vector<int> vals;for(auto&x:b.balls)vals.push_back(4*x.p+x.color);sort(vals.begin(),vals.end());
 out+=K4_N62[vals.size()];for(int v:vals){out+=K4_N62[v/62];out+=K4_N62[v%62];}
 return out;
}
Board parseCode(string code){
 code=trim(code);if(code.rfind("K4.",0)!=0)throw runtime_error("expected K4. board code");
 string s=code.substr(3);for(char c:s)if(!isalnum((unsigned char)c))throw runtime_error("invalid K4 board code: only letters and digits may follow K4.");
 size_t pos=0;
 auto next=[&]()->char{if(pos>=s.size())throw runtime_error("invalid K4 board code: truncated");return s[pos++];};
 auto n62=[&]()->int{return (int)K4_N62.find(next());};
 auto num=[&](int mx){int v=n62();if(v>mx)throw runtime_error("invalid K4 board code: value out of range");return v;};
 Board b;b.w=n62();b.h=n62();int wc=num(2);
 if(b.w<1||b.w>15||b.h<1||b.h>15)throw runtime_error("invalid K4 board code: board size must be 1 to 15");
 if(wc==1)b.wallColor=0;else if(wc==2)b.wallColor=1;
 int w=b.w,total=b.w*b.h,cell=0;vector<pair<int,int>> gaps;
 while(cell<total){int rem=total-cell;char c=next();
  if(c>='0'&&c<='9'){if(c=='0')throw runtime_error("invalid K4 board code: floor run starts with 0");int v=c-'0';while(v<rem&&pos<s.size()&&isdigit((unsigned char)s[pos]))v=v*10+(s[pos++]-'0');if(v>rem)throw runtime_error("invalid K4 board code: grid too long");cell+=v;continue;}
  int li=(int)K4_LETTERS.find(c);if(li==51)throw runtime_error("invalid K4 board code: Z is reserved");
  if(li<6){int n=li+1;if(n>rem)throw runtime_error("invalid K4 board code: grid too long");for(int k=0;k<n;k++)b.wall.push_back(cell+k);cell+=n;continue;}
  int p=cell++;
  if(li<10){b.wall.push_back(p);gaps.push_back({p,li-6});}
  else if(li<14)b.arrows.push_back({p,li-10,false,0});
  else if(li<18)b.goals.push_back((li-14)*MAX_CELLS+p);
  else if(li<20)b.gates.push_back({p,"",li==19});
  else if(li==20)b.switches.push_back({p,"",false,{}});
  else if(li<31){int k=li-21;b.teleports.push_back({p,k>>1,"",!(k&1)});}
  else if(li<43){int k=li-31;b.arrows.push_back({p,k&3,true,k>>2});}
  else b.hexes.push_back({p,K4_HEX[li-43],""});
 }
 struct O{int p,side;};vector<O> opens;
 for(auto&g:gaps){int x=g.first%w-dx[g.second],y=g.first/w-dy[g.second];if(x<0||x>=w||y<0||y>=b.h)throw runtime_error("invalid K4 board code: tunnel gap without floor cell");opens.push_back({y*w+x,g.second});}
 int edgeCount=num(61);for(int k=0;k<edgeCount;k++){int i=n62();if(i>=2*(w+b.h))throw runtime_error("invalid K4 board code: edge opening out of range");int x,y,side;k4FromPerimeter(w,b.h,i,x,y,side);opens.push_back({(y-1)*w+x-1,side});}
 if(opens.size()%2)throw runtime_error("invalid K4 board code: odd number of tunnel openings");
 if(!opens.empty()){vector<int> un(opens.size());for(int i=0;i<(int)un.size();i++)un[i]=i;
  auto push=[&](int a,int z){O A=opens[a],Z=opens[z];if(A.p*4+A.side>Z.p*4+Z.side)swap(A,Z);b.tunnels.push_back({A.p,A.side,Z.p,Z.side});};
  while(un.size()>2){vector<int> rest(un.begin()+1,un.end());int j=n62();if(j>=(int)rest.size())throw runtime_error("invalid K4 board code: tunnel pairing out of range");push(un[0],rest[j]);rest.erase(rest.begin()+j);un=rest;}
  push(un[0],un[1]);
  sort(b.tunnels.begin(),b.tunnels.end(),[](const Tunnel&a,const Tunnel&z){return a.pa*4+a.sa<z.pa*4+z.sa;});}
 for(int i=0;i<(int)b.gates.size();i++)b.gates[i].id="G"+to_string(i+1);
 for(int i=0;i<(int)b.teleports.size();i++)b.teleports[i].id="T"+to_string(i+1);
 for(int i=0;i<(int)b.switches.size();i++)b.switches[i].id="S"+to_string(i+1);
 if(!b.switches.empty()){
  int groups=num(61);if(!groups)throw runtime_error("invalid K4 board code: no switch groups");
  vector<int> swGroup,gateGroup,teleGroup;
  if(groups==1){swGroup.assign(b.switches.size(),1);gateGroup.assign(b.gates.size(),1);}
  else{for(size_t i=0;i<b.switches.size();i++){int g=n62();if(g<1||g>groups)throw runtime_error("invalid K4 board code: group out of range");swGroup.push_back(g);}
   for(size_t i=0;i<b.gates.size();i++){int g=n62();if(g<1||g>groups)throw runtime_error("invalid K4 board code: group out of range");gateGroup.push_back(g);}}
  for(size_t i=0;i<b.teleports.size();i++)teleGroup.push_back(num(groups));
  for(size_t i=0;i<b.switches.size();i++){auto&sw=b.switches[i];
   for(size_t k=0;k<b.gates.size();k++)if(gateGroup[k]==swGroup[i])sw.controls.push_back(b.gates[k].id);
   for(size_t k=0;k<b.teleports.size();k++)if(teleGroup[k]==swGroup[i])sw.controls.push_back(b.teleports[k].id);
   if(sw.controls.empty())throw runtime_error("invalid K4 board code: a switch group controls nothing");}
 }
 int ballCount=num(61);if(!ballCount)throw runtime_error("invalid K4 board code: no balls");
 for(int k=0;k<ballCount;k++){int v=n62()*62;v+=n62();if(v>=4*total)throw runtime_error("invalid K4 board code: ball out of range");b.balls.push_back({v>>2,v&3,0,""});}
 if(pos!=s.size())code=code.substr(0,3+pos); // anything after the balls is an embedded route (not needed by the solver)
 // Core.validateBoard sorts balls by color, then (y,x).
 stable_sort(b.balls.begin(),b.balls.end(),[](const Ball&a,const Ball&z){return a.color!=z.color?a.color<z.color:a.p<z.p;});
 for(int i=0;i<(int)b.balls.size();i++){int count=0,k=0;for(int j=0;j<(int)b.balls.size();j++)if(b.balls[j].color==b.balls[i].color){count++;if(j<=i)k++;}b.balls[i].ordinal=k;b.balls[i].name=string(1,COLORS[b.balls[i].color])+(count==1?"":to_string(k));}
 {int gc[4]={0,0,0,0},bc[4]={0,0,0,0};for(int g:b.goals)gc[g/MAX_CELLS]++;for(const Ball&x:b.balls)bc[x.color]++;for(int c=0;c<4;c++)if(gc[c]!=bc[c])throw runtime_error(string("invalid K4 board code: need exactly one ")+COLORS[c]+" goal per "+COLORS[c]+" ball");} // v0.27: no extra goals
 // K4 grid cells cannot overlap, but the separate balls section can encode invalid placements.
 // Check these before creating a search state (same restrictions as browser Core.validateBoard).
 {
  vector<uint8_t> blocked(total,0),occupied(total,0),fixedWall(total,0);
  for(int p:b.wall){blocked[p]=1;fixedWall[p]=1;}
  for(const Gate&g:b.gates)if(g.active)blocked[g.p]=1;
  for(const Ball&ball:b.balls){
   if(blocked[ball.p])throw runtime_error("invalid K4 board code: a ball starts in a wall or active gate");
   if(occupied[ball.p])throw runtime_error("invalid K4 board code: two balls start in the same cell");
   occupied[ball.p]=1;
  }
  for(const Tunnel&t:b.tunnels)if(fixedWall[t.pa]||fixedWall[t.pb])
   throw runtime_error("invalid K4 board code: a tunnel opening lies in a fixed wall");
 }
 b.initialize();
 string again;try{again=codeK4(b);}catch(const exception&e){throw runtime_error(string("invalid K4 board code: ")+e.what());}
 if(again!=code)throw runtime_error("invalid K4 board code: not in canonical form");
 return b;
}
string readInput(const string& argument){ifstream f(argument,ios::binary);if(f.good()){string s((istreambuf_iterator<char>(f)),{});return trim(s);}return argument;}
string catalogCode(const string& id,const string& filename){ifstream file(filename);if(!file)throw runtime_error("cannot open catalog: "+filename);string line;while(getline(file,line)){line=trim(line);string prefix=id+" = ";if(line.rfind(prefix,0)==0){string rest=trim(line.substr(prefix.size()));return rest.substr(0,rest.find_first_of(" \t"));}}throw runtime_error("level not found: "+id);}
static const char* SOLVER_VERSION="0.30"; // Solver's own version, independent of the web app's APP_VERSION.
// ---- Core entry point (shared by the CLI and the WebAssembly build) ----
struct Cli{Limits lim;string input,level,catalog="levels.js";bool version=false,help=false,json=false;};
static const char* HELP_TEXT="Kunundrum exact C++ solver (K4)\nUsage: kunsolve BOARD_CODE_OR_FILE [--algorithm auto|forward|bidirectional|beam] [--beam-width N] [--beam-heuristic static|dynamic] [--seed N] [--split-depth P] [--reverse-depth R] [--disk-dir DIR] [--disk-buckets N] [--threads N] [--max-states N] [--seconds N] [--max-memory MB] [--max-depth N] [--max-score N] [--no-groups] [--group-cap N] [--difficulty] [--quiet] [--version]\n       kunsolve --level ID [--catalog levels.js] [options]\nOutput: lowest-score route (fewest moves among equal scores; on hex-free boards also the fewest groups among those, see --group-cap), its score, move and group count, and its K4 board code.\nauto = bidirectional search when applicable (no hexes, equal goals/balls, at least 3 balls), else forward.\nbeam = heuristic: certifies optimality (exit 0) only on hex-free boards when no state was ever dropped by the beam width, otherwise an upper bound (exit 2).\n0 = unlimited for --max-states, --seconds and --max-memory (memory is then the real limit).\nExit codes: 0 optimal, 2 inconclusive, 3 exhausted/unsolvable, 4 no solution within --max-depth or --max-score (proved bound), 1 error.\n";
// Same flags as the command line; the WebAssembly export passes its options as a flag string.
static Cli parseArgs(const vector<string>&args){
 Cli c;Limits&lim=c.lim;string&input=c.input,&level=c.level,&catalog=c.catalog;
 for(size_t i=0;i<args.size();i++){const string&a=args[i];auto value=[&](){if(++i>=args.size())throw runtime_error("missing argument for "+a);return args[i];};
  if(a=="--version"){c.version=true;return c;}
  if(a=="--help"||a=="-h"){c.help=true;return c;}
  if(a=="--json"){c.json=true;continue;}
   else if(a=="--level")level=value();else if(a=="--catalog")catalog=value();else if(a=="--algorithm")lim.algorithm=value();else if(a=="--max-states"){lim.maxStates=stoull(value());if(lim.maxStates==0)lim.maxStates=UINT64_MAX;}else if(a=="--threads"){lim.threads=stoi(value());if(lim.threads<0)throw runtime_error("--threads must be >= 0");}else if(a=="--max-memory"){lim.maxBytes=stoull(value())<<20;}else if(a=="--seconds")lim.seconds=stod(value());else if(a=="--max-score"){lim.maxScore=stoll(value());lim.scoreCap=true;if(lim.maxScore<-1000000000000LL||lim.maxScore>1000000000000LL)throw runtime_error("--max-score out of range");}else if(a=="--max-depth"){lim.maxDepth=stoi(value());if(lim.maxDepth<1)throw runtime_error("--max-depth must be at least 1");}else if(a=="--beam-width"){lim.beamWidth=stoull(value());if(lim.beamWidth<1)throw runtime_error("--beam-width must be at least 1");}else if(a=="--beam-heuristic"){string v=value();if(v!="static"&&v!="dynamic")throw runtime_error("--beam-heuristic must be static or dynamic");lim.beamDynamic=v=="dynamic";}else if(a=="--seed")lim.seed=stoull(value());else if(a=="--disk-dir")lim.diskDir=value();else if(a=="--disk-buckets"){lim.diskBuckets=stoi(value());if(lim.diskBuckets<1||lim.diskBuckets>65536)throw runtime_error("--disk-buckets must be between 1 and 65536");}else if(a=="--split-depth"){lim.splitDepth=stoi(value());if(lim.splitDepth<0||lim.splitDepth>64)throw runtime_error("--split-depth must be between 0 and 64");}else if(a=="--reverse-depth"){lim.reverseDepth=stoi(value());if(lim.reverseDepth<0)throw runtime_error("--reverse-depth must be >= 0");}else if(a=="--quiet")lim.verbose=false;else if(a=="--no-groups")lim.minGroups=false;else if(a=="--difficulty")lim.difficulty=true;else if(a=="--group-cap")lim.groupCap=(size_t)stoull(value());else if(a.rfind("--",0)==0)throw runtime_error("unknown option: "+a);else if(input.empty())input=a;else throw runtime_error("unexpected argument: "+a);
 }
 return c;
}
struct Outcome{bool groupsOptimal=false;double decisionDensity=-1;int groups=0;int exit=1;string status,algorithm,solution,error,text;bool hasSolution=false,hasLowerScore=false;long long score=0,lowerScore=0;int moves=0,lowerMoves=0;uint64_t states=0,transitions=0,memMB=0;double elapsed=0;};
static string jstr(const string&s){string r="\"";for(unsigned char ch:s){if(ch=='"'||ch=='\\'){r+='\\';r+=(char)ch;}else if(ch<0x20){char b[8];snprintf(b,sizeof b,"\\u%04x",ch);r+=b;}else r+=(char)ch;}return r+"\"";}
static string toJson(const Outcome&o){ostringstream j;j<<"{\"exit\":"<<o.exit<<",\"status\":"<<jstr(o.status)<<",\"hasSolution\":"<<(o.hasSolution?"true":"false")<<",\"score\":"<<o.score<<",\"moves\":"<<o.moves<<",\"groups\":"<<o.groups<<",\"groupsOptimal\":"<<(o.groupsOptimal?"true":"false")<<",\"decisionDensity\":"<<(o.decisionDensity>=0?to_string(o.decisionDensity):"null")<<",\"solution\":"<<jstr(o.solution)<<",\"lowerMoves\":"<<o.lowerMoves<<",\"hasLowerScore\":"<<(o.hasLowerScore?"true":"false")<<",\"lowerScore\":"<<o.lowerScore<<",\"algorithm\":"<<jstr(o.algorithm)<<",\"states\":"<<o.states<<",\"transitions\":"<<o.transitions<<",\"memoryMB\":"<<o.memMB<<",\"elapsed\":"<<o.elapsed<<",\"error\":"<<jstr(o.error)<<"}";return j.str();}
// Solves one board code. Writes progress lines to LOG; never throws (errors go to Outcome::error, exit 1).
static Outcome solveBoard(const string&input,Limits lim){
 Outcome o;ostringstream os;
 try{
  o.exit=[&]()->int{
  if(lim.maxStates<2||lim.seconds<0)throw runtime_error("invalid resource limits");
  {int t=lim.threads;
#ifdef KUN_THREADS
   if(t<=0){t=(int)max(1u,thread::hardware_concurrency());}
   t=min(t,64);
#else
   t=1;
#endif
   lim.threads=t;}
  Board b=parseCode(input);LOG<<"board ("<<b.w<<"x"<<b.h<<") "<<b.n<<" balls, "<<b.hexes.size()<<" hexes, "<<b.switches.size()<<" switches\n";
  const int userDepth=lim.maxDepth;
  if(lim.scoreCap&&b.hexes.empty()&&lim.maxScore>=1){ // without hexes the score is the move count, so the score bound is a depth bound (also usable by the bidirectional search)
   lim.maxDepth=lim.maxDepth>0?(int)min<long long>(lim.maxDepth,lim.maxScore):(int)min<long long>(lim.maxScore,1000000);
  }
  ClockLimit timer(lim.seconds);
  SearchResult res;
  Packer pk;pk.init(b);
  int terminalBits=(int)(pk.groups.size()+pk.teles.size());
  bool feasibleSeeds=terminalBits<=16&&(1ULL<<terminalBits)<=lim.maxStates/4;
  bool canBi=b.staticReverse&&feasibleSeeds;
  if(lim.algorithm=="bidirectional"&&!canBi)throw runtime_error("bidirectional search requires no hexagons and an affordable terminal-state enumeration");
  if((lim.splitDepth>0||!lim.diskDir.empty())&&!(lim.algorithm=="bidirectional"||(lim.algorithm=="auto"&&canBi)))throw runtime_error("--split-depth and --disk-dir require the bidirectional search");
  if(lim.algorithm=="bidirectional"||(lim.algorithm=="auto"&&canBi))res=bidirectional(b,lim,timer,pk);
  else if(lim.algorithm=="beam")res=beamSearch(b,lim,timer,pk);
  else if(lim.algorithm=="auto"||lim.algorithm=="forward")res=forwardBFS(b,lim,timer,pk);
  else throw runtime_error("unknown algorithm");
  o.algorithm=res.algorithm;o.states=res.states;o.transitions=res.transitions;o.memMB=res.bytes>>20;o.elapsed=timer.elapsed();
  os<<"Algorithm: "<<res.algorithm<<"\n"<<(userDepth>0?"Depth limit: "+to_string(userDepth)+"\n":string())+(lim.scoreCap?"Score limit: "+to_string(lim.maxScore)+"\n":string())<<"States: "<<res.states<<"\nTransitions: "<<res.transitions<<"\nMemory: "<<(res.bytes>>20)<<" MB\nElapsed: "<<timer.elapsed()<<" s\n";
  if(res.solved){int score;auto route=labelAndVerify(b,res.path,score);bool optimal=res.exhaustive;
   o.status=optimal?"OPTIMAL":"SOLUTION FOUND (optimality not certified)";o.groupsOptimal=optimal&&(res.groupsOptimal||route.size()<=1);o.decisionDensity=optimal?res.decisionDensity:-1;o.hasSolution=true;o.score=score;o.moves=(int)route.size();o.solution=formatMoves(b,route);{int last=-1;for(const auto&m:route){if(m.ball!=last)o.groups++;last=m.ball;}}
   os<<o.status<<"\nScore: "<<score<<"\nMoves: "<<o.moves<<"\nGroups: "<<o.groups<<"\nSolution: "<<o.solution<<"\n";
   if(!optimal&&res.provenMoves>0&&res.provenMoves<(int)route.size()){o.lowerMoves=res.provenMoves+1;os<<"Lower bound: at least "<<o.lowerMoves<<" moves\n";}
   if(!optimal)LOG<<"WARNING: search did not complete the layers needed to certify optimality\n";
   return optimal?0:2;
  }
  if(res.boundProved){
   if(lim.scoreCap){o.status="NO SOLUTION WITH SCORE <= "+to_string(lim.maxScore)+(userDepth>0?" WITHIN "+to_string(userDepth)+" MOVES":string());os<<o.status<<"\n";if(userDepth==0){o.hasLowerScore=true;o.lowerScore=lim.maxScore+1;os<<"Lower bound: score at least "<<o.lowerScore<<"\n";}}
   else{o.status="NO SOLUTION WITHIN "+to_string(lim.maxDepth)+" MOVES";o.lowerMoves=lim.maxDepth+1;os<<o.status<<"\nLower bound: at least "<<o.lowerMoves<<" moves\n";}
   return 4;}
  o.status=res.exhaustive?"UNSOLVABLE":"INCONCLUSIVE";os<<o.status<<"\n";if(!res.exhaustive&&res.provenMoves>0){o.lowerMoves=res.provenMoves+1;os<<"Lower bound: at least "<<o.lowerMoves<<" moves (no solution within "<<res.provenMoves<<" moves)\n";}return res.exhaustive?3:2;

  }();
 }catch(const bad_alloc&){o.error="out of memory";o.exit=1;LOG<<"Error: out of memory\n";}
 catch(const exception&e){o.error=e.what();o.exit=1;LOG<<"Error: "<<e.what()<<"\n";}
 o.text=os.str();return o;
}
int main(int argc,char**argv){
 try{
  Cli c=parseArgs(vector<string>(argv+1,argv+argc));
  if(c.version){cout<<"kunsolve v"<<SOLVER_VERSION<<"\n";return 0;}
  if(c.help){cout<<HELP_TEXT;return 0;}
  string input=c.input;
  if(input.empty()&&c.level.empty())throw runtime_error("missing board code/file or --level");
  if(!c.level.empty())input=catalogCode(c.level,c.catalog);else if(input=="-"){input=string((istreambuf_iterator<char>(cin)),{});}else input=readInput(input);
  Outcome o=solveBoard(input,c.lim);
  if(c.json)cout<<toJson(o)<<"\n";else cout<<o.text;
  return o.exit;
 }catch(const exception&e){cerr<<"Error: "<<e.what()<<"\n";return 1;}
}
#ifdef __EMSCRIPTEN__
// ---- WebAssembly export: kun_solve(boardCode, "--flag value ...") -> JSON (see toJson). Progress lines go to Module.onProgress(line). ----
#include <emscripten.h>
EM_JS(void,kun_progress,(const char* line),{if(Module.onProgress)Module.onProgress(UTF8ToString(line));});
EM_JS_DEPS(kun_progress_deps,"$UTF8ToString");
namespace{struct LineBuf:streambuf{string cur;int overflow(int ch)override{if(ch=='\n'){kun_progress(cur.c_str());cur.clear();}else if(ch!=EOF)cur+=(char)ch;return ch==EOF?0:ch;}};}
extern "C" EMSCRIPTEN_KEEPALIVE const char* kun_solve(const char*code,const char*flags){
 static string out;LineBuf lb;ostream ls(&lb);g_log=&ls;Outcome o;
 try{vector<string> args;istringstream is(flags?flags:"");string w;while(is>>w)args.push_back(w);Cli c=parseArgs(args);o=solveBoard(code?code:"",c.lim);}
 catch(const exception&e){o.error=e.what();o.exit=1;}
 g_log=&cerr;out=toJson(o);return out.c_str();
}
#endif
