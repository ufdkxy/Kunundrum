// Region game (closure-less wing, row 3 open). Colors R,G,B,Y=0..3. Cells: (x-2)*5+(y-1) for x2..4,y1..5; 15=(2,6),16=(3,6),17=(4,6).
#include <bits/stdc++.h>
using namespace std;
typedef unsigned long long u64;
struct St{u64 a=0,b=0;bool operator==(const St&o)const{return a==o.a&&b==o.b;}};
struct H{size_t operator()(const St&s)const{return s.a*0x9E3779B97F4A7C15ULL^(s.b+0x7F4A7C15ULL)*0xC2B2AE3D27D4EB4FULL;}};
// unpacked
struct U{uint8_t occ[18];uint8_t pa[4],pu[4],rt[4];};
static St pack(const U&u){St s;for(int i=0;i<16;i++)s.a|=(u64)u.occ[i]<<(4*i);for(int i=16;i<18;i++)s.b|=(u64)u.occ[i]<<(4*(i-16));for(int c=0;c<4;c++){s.b|=(u64)u.pa[c]<<(8+2*c);s.b|=(u64)u.pu[c]<<(16+2*c);s.b|=(u64)u.rt[c]<<(24+2*c);}return s;}
static U unpack(const St&s){U u;for(int i=0;i<16;i++)u.occ[i]=(s.a>>(4*i))&15;for(int i=16;i<18;i++)u.occ[i]=(s.b>>(4*(i-16)))&15;for(int c=0;c<4;c++){u.pa[c]=(s.b>>(8+2*c))&3;u.pu[c]=(s.b>>(16+2*c))&3;u.rt[c]=(s.b>>(24+2*c))&3;}return u;}
static int cx(int i){return i<15?2+i/5:2+(i-15);} static int cy(int i){return i<15?1+i%5:6;}
static int idxOf(int x,int y){if(x<2||x>4||y<1||y>6)return -1;if(y==6)return 15+(x-2);return (x-2)*5+(y-1);}
const int T1=9;const int goalCell[4]={0,13,10,3}; // R(2,1) G(4,4) B(4,1) Y(2,4)
const int DX[4]={0,0,-1,1},DY[4]={1,-1,0,0}; // u d l r
int nb[18][4];
struct Out{int kind;int cell;}; // 0 STOP,1 EXIT,2 RIGHT
static int slide(const U&u,int cur,int hd,bool moved,Out*o){
  int n=0;
  for(;;){int nx=cx(cur)+DX[hd],ny=cy(cur)+DY[hd];int j=idxOf(nx,ny);
    if(j>=0){if(u.occ[j])break;if(j==T1){o[n++]={2,0};o[n++]={0,T1};return n;}cur=j;moved=true;}
    else{if(cur==17&&(hd==3||hd==0)){o[n++]={1,0};return n;}break;}}
  if(moved)o[n++]={0,cur};return n;}
int B_;int hOf(const U&u){int h=0;for(int c=0;c<4;c++)h+=2*u.pa[c]+u.pu[c];for(int i=0;i<18;i++)if(u.occ[i]>=1&&u.occ[i]<=4)h++;return h;}
bool terminal(const U&u){for(int c=0;c<4;c++)if(u.occ[goalCell[c]]!=5+c)return false;for(int c=0;c<4;c++)if(u.pa[c]||u.pu[c])return false;for(int i=0;i<18;i++)if(u.occ[i]>=1&&u.occ[i]<=4)return false;return true;}
static void place(U&u,int c,int cell){u.occ[cell]=(goalCell[c]==cell)?5+c:1+c;}
int main(int argc,char**argv){B_=atoi(argv[1]);
  U s0;memset(&s0,0,sizeof s0);for(int c=0;c<4;c++)s0.pa[c]=2;
  unordered_set<St,H> seen;seen.reserve(1<<26);vector<St> layer{pack(s0)};seen.insert(layer[0]);
  int g=0;
  while(!layer.empty()&&g<B_){vector<St> nxt;bool found=false;
    auto add=[&](const U&t){if(g+1+hOf(t)>B_)return;St k=pack(t);if(seen.insert(k).second){nxt.push_back(k);if(terminal(t))found=true;}};
    for(const St&s:layer){U u=unpack(s);Out o[3];
      for(int c=0;c<4;c++){
        if(u.pa[c]&&!u.occ[17]){int n=slide(u,17,2,true,o);for(int k=0;k<n;k++)if(o[k].kind==0){U t=u;t.pa[c]--;place(t,c,o[k].cell);add(t);}}
        if(u.pu[c]&&!u.occ[17]){int n=slide(u,17,1,true,o);for(int k=0;k<n;k++)if(o[k].kind==0){U t=u;t.pu[c]--;place(t,c,o[k].cell);add(t);}}
        if(u.rt[c]&&!u.occ[T1]){for(int hd=0;hd<4;hd++){int n=slide(u,T1,hd,true,o);for(int k=0;k<n;k++)if(o[k].kind==0){U t=u;t.rt[c]--;place(t,c,o[k].cell);add(t);}}}
        if(u.pa[c]){U t=u;t.pa[c]--;t.pu[c]++;add(t);} if(u.pu[c]){U t=u;t.pu[c]--;t.pa[c]++;add(t);}
      }
      for(int i=0;i<18;i++){int v=u.occ[i];if(v<1||v>4)continue;int c=v-1;
        for(int hd=0;hd<4;hd++){int n=slide(u,i,hd,false,o);for(int k=0;k<n;k++){U t=u;t.occ[i]=0;
          if(o[k].kind==0)place(t,c,o[k].cell);else if(o[k].kind==1){if(hd==3)t.pa[c]++;else t.pu[c]++;}else t.rt[c]++;add(t);}}}
    }
    g++;layer.swap(nxt);fprintf(stderr,"cost %d states %zu total %zu\n",g,layer.size(),seen.size());
    if(found){printf("bound %d: MIN COST %d\n",B_,g);return 0;}
  }
  printf("bound %d: no solution with cost <= %d\n",B_,B_);return 0;}
