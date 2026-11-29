// Two-wing relaxed game for 15.8. Cells 0..17 left region, 18..35 right region (mirror x->15-x). Colors R,G,B,Y=0..3.
#include <bits/stdc++.h>
using namespace std;
typedef unsigned long long u64;
#include "hall10.h"
#include "shaft11.h"
struct S{uint8_t occ[36];uint8_t n[4][10],nOff[4],nOn[4];uint8_t a,b,p1,p2,k1,k2,fl;uint16_t sa;};
typedef unsigned __int128 u128;
struct Key{u128 v;bool operator==(const Key&o)const{return v==o.v;}};
static const int GC[8]={0,13,10,3,18,31,28,21};
static int isGoal[36];static int *encC[4],*decC[4];static int NCMB[4];
static void initC(){for(int c=0;c<4;c++){encC[c]=(int*)malloc(531441*sizeof(int));decC[c]=(int*)malloc(531441*sizeof(int));int n=0;bool nk=(c==1||c==3);
  for(int f=0;f<531441;f++){int t=f,sm=0;bool ok=true;for(int i=0;i<12;i++){int d=t%3;t/=3;sm+=d;if(d&&((i<10&&i>=KC[c])||(i>=10&&!nk)))ok=false;}encC[c][f]=-1;if(ok&&sm<=2){encC[c][f]=n;decC[c][n++]=f;}}NCMB[c]=n;}}
static Key pack(const S&s){u128 v=0;
  for(int i=0;i<36;i++){int o=s.occ[i];if(isGoal[i]){v=v*6+(o>=5?5:o);}else v=v*5+o;}
  for(int c=0;c<4;c++){int f=s.nOn[c];f=f*3+s.nOff[c];for(int q=9;q>=0;q--)f=f*3+s.n[c][q];v=v*NCMB[c]+encC[c][f];}v=v*NARR+s.sa;
  v=v*25+(s.k1*5+s.k2);return Key{v+1};}
static const int goalLc[4]={0,13,10,3},goalRc[4]={18,31,28,21};
static S unpack(const Key&k){S s;memset(&s,0,sizeof s);u128 v=k.v-1;int f=v%25;v/=25;s.k1=f/5;s.k2=f%5;s.a=s.k1&1;s.b=s.k2&1;s.p1=s.k1>0;s.p2=s.k2>0;
  s.sa=v%NARR;v/=NARR;for(int c=3;c>=0;c--){int g=decC[c][v%NCMB[c]];v/=NCMB[c];for(int q=0;q<10;q++){s.n[c][q]=g%3;g/=3;}s.nOff[c]=g%3;g/=3;s.nOn[c]=g%3;}
  for(int i=35;i>=0;i--){if(isGoal[i]){int o=v%6;v/=6;if(o==5){int c=0;for(int q=0;q<4;q++)if(goalLc[q]==i||goalRc[q]==i)c=q;o=5+c;}s.occ[i]=o;}else{s.occ[i]=v%5;v/=5;}}
  return s;}
struct KH{size_t operator()(const Key&k)const{u64 a=(u64)k.v,b=(u64)(k.v>>64);u64 h=a*0x9E3779B97F4A7C15ULL;h^=(b+0x7F4A7C15ULL)*0xC2B2AE3D27D4EB4FULL;h^=h>>31;h*=0x94D049BB133111EBULL;return h^(h>>29);}};
struct Table{u128*t;size_t cap,mask,n=0;Table(int lg){cap=(size_t)1<<lg;mask=cap-1;t=(u128*)calloc(cap,16);if(!t){fprintf(stderr,"alloc fail\n");exit(2);}}
  bool insert(const Key&k){size_t i=KH()(k)&mask;for(;;){if(t[i]==0){t[i]=k.v;n++;if(n*10>cap*95/10){fprintf(stderr,"table full\n");exit(3);}return true;}if(t[i]==k.v)return false;i=(i+1)&mask;}}
  size_t size()const{return n;}};
int cxs[36],cys[36],idxAt[16][8];
const int DX[4]={0,0,-1,1},DY[4]={1,-1,0,0}; // u d l r
const int goalL[4]={0,13,10,3},goalR[4]={18,31,28,21};
const int L3[3]={2,7,12},R3[3]={20,25,30};
struct Out{int t,cell;}; // 0 STOP,1 EXITA,2 EXITU,3 EXITV,4 NOOK1,5 NOOK2
static void slide(const bool*closed,const uint8_t*occ,int cur,int hd,bool moved,int color,vector<Out>&out){
  for(;;){int x=cxs[cur]+DX[hd],y=cys[cur]+DY[hd];int j=(x>=0&&x<16&&y>=0&&y<8)?idxAt[x][y]:-1;
    if(j>=0){ if(closed[j]||occ[j])break;
      if(j==9||j==27){int p=(j==9)?27:9;if(occ[p]){cur=j;moved=true;break;}cur=p;moved=true;continue;}
      cur=j;moved=true;continue;}
    else{
      if(cur==17&&hd==3){out.push_back({1,17});if(color==1)out.push_back({4,0});
        if(!closed[35]&&!occ[35])slide(closed,occ,35,3,true,color,out);
        slide(closed,occ,17,2,true,color,out);return;}
      if(cur==17&&hd==0){out.push_back({2,0});return;}
      if(cur==35&&hd==2){out.push_back({1,35});if(color==3)out.push_back({5,0});
        if(!closed[17]&&!occ[17])slide(closed,occ,17,2,true,color,out);
        slide(closed,occ,35,3,true,color,out);return;}
      if(cur==35&&hd==0){out.push_back({3,0});return;}
      break;}}
  if(moved)out.push_back({0,cur});}
static void computeClosed(const S&s,bool*cl){for(int i=0;i<36;i++)cl[i]=false;if(s.a)for(int k=0;k<3;k++)cl[L3[k]]=true;if(s.b)for(int k=0;k<3;k++)cl[R3[k]]=true;if(!s.b)cl[17]=true;if(!s.a)cl[35]=true;}
static int hOf(const S&s){int h=0;for(int c=0;c<4;c++){h+=2*s.nOff[c]+3*s.nOn[c]+ARR_SHC[s.sa][c]*FL[c][KS[c]];for(int k=0;k<KC[c];k++)h+=FL[c][k]*s.n[c][k];}
  for(int i=0;i<36;i++)if(s.occ[i]>=1&&s.occ[i]<=4)h++;
  int n1=s.nOff[1]+s.nOn[1],n2=s.nOff[3]+s.nOn[3];
  auto pitEmpty=[&](int base){static const int pc[6]={0,1,5,6,10,11};for(int k=0;k<6;k++){int v=s.occ[base+pc[k]];if(v>=1&&v<=4)return false;}return true;};
  if(!s.p1)h+=n1?2:3;else if(s.a&&(s.occ[0]!=5||s.occ[10]!=7)&&pitEmpty(0))h+=n1?2:3;
  if(!s.p2)h+=n2?2:3;else if(s.b&&(s.occ[18]!=5||s.occ[28]!=7)&&pitEmpty(18))h+=n2?2:3;
  return h;}
static int PCAP=99;

static bool terminal(const S&s){for(int c=0;c<4;c++)if(s.occ[goalL[c]]!=5+c||s.occ[goalR[c]]!=5+c)return false;return true;}
static void place(S&t,int c,int cell){t.occ[cell]=(cell==goalL[c]||cell==goalR[c])?5+c:1+c;}
static bool CHK=false,HIT=false;static Key TGT;
int main(int argc,char**argv){int B=atoi(argv[1]);CHK=argc>5&&string(argv[5])=="chk";if(CHK)B=1000000000;
  memset(idxAt,-1,sizeof idxAt);
  for(int i=0;i<18;i++){int x,y;if(i<15){x=2+i/5;y=1+i%5;}else{x=2+(i-15);y=6;}cxs[i]=x;cys[i]=y;cxs[i+18]=15-x;cys[i+18]=y;}
  for(int i=0;i<36;i++)idxAt[cxs[i]][cys[i]]=i;
  initC();for(int i=0;i<8;i++)isGoal[GC[i]]=1;S s0;memset(&s0,0,sizeof s0);for(int c=0;c<4;c++){(void)c;}
  if(CHK){auto rd=[&](S&q){memset(&q,0,sizeof q);int v;for(int i=0;i<36;i++){scanf("%d",&v);q.occ[i]=v;}for(int c=0;c<4;c++)for(int k=0;k<10;k++){scanf("%d",&v);q.n[c][k]=v;}for(int c=0;c<4;c++){scanf("%d",&v);q.nOff[c]=v;}for(int c=0;c<4;c++){scanf("%d",&v);q.nOn[c]=v;}scanf("%d",&v);q.k1=v;scanf("%d",&v);q.k2=v;scanf("%d",&v);q.sa=v;};S x,y;rd(x);if(argc>6){S xx=unpack(pack(x));printf("%d\n",hOf(xx));return 0;}rd(y);s0=unpack(pack(x));TGT=pack(y);}
  for(int i=0;i<8;i++)isGoal[GC[i]]=1;int LG=argc>2?atoi(argv[2]):26;size_t CAP=argc>3?atoll(argv[3]):0;PCAP=argc>4?atoi(argv[4]):99;Table seen(LG);vector<Key> layer{pack(s0)};seen.insert(layer[0]);int g=0;vector<vector<Key>> lays{layer};vector<vector<int>> pars{vector<int>{0}};
  while(!layer.empty()&&g<(CAP?200:B)){vector<Key> nxt;vector<int> npar;bool found=false;int curP=0;
    auto add=[&](const S&t){if(!CAP&&g+1+hOf(t)>B)return;Key k=pack(t);if(CHK&&k==TGT)HIT=true;if(seen.insert(k)){nxt.push_back(k);if(CAP)npar.push_back(curP);if(terminal(t))found=true;}};
    for(size_t li=0;li<layer.size();li++){curP=li;const Key kk=layer[li];S s=unpack(kk);bool cl[36];computeClosed(s,cl);vector<Out> outs;
      // hall classes (generated from the real engine); an edge that needs a blocker is allowed only if another ball can stand there
      int nH=0,nS=0,nW=0;for(int c=0;c<4;c++){for(int k=0;k<KC[c];k++)nH+=s.n[c][k];nS+=ARR_SHC[s.sa][c];nH+=s.nOff[c]+s.nOn[c];}for(int i=0;i<36;i++)if(s.occ[i])nW++;
      auto AV=[&](int mH,int mS,int mW){int av=1;if(nH-mH>=1)av|=2;if(nS-mS>=1)av|=4;if(nW-mW>=1)av|=8;return av;};
      auto OV=[&](const int(&A)[4][4],int av,int c){int r=0;for(int v=0;v<4;v++)if(av>>v&1)r|=A[v][c];return r;};
      auto OK=[&](const int(&A)[4][4][10],int av,int c,int k){int r=0;for(int v=0;v<4;v++)if(av>>v&1)r|=A[v][c][k];return r;};
      for(int q=0;q<MAXDEG;q++){int nx=ARR_NXT[s.sa][q];if(nx<0)break;S t=s;t.sa=nx;add(t);} /* internal shaft move */
      for(int c=0;c<4;c++){
        if(s.nOff[c]){int av=AV(1,0,0),m=OV(NKX,av,c);for(int k=0;k<KC[c];k++)if(m>>k&1){S t=s;t.nOff[c]--;t.n[c][k]++;add(t);}}
        if(s.nOn[c]){S t=s;t.nOn[c]--;t.nOff[c]++;add(t);}
        if(s.nOn[c]){int av=AV(1,0,0),m=OV(NKXS,av,c);for(int k=0;k<KC[c];k++)if(m>>k&1){S t=s;t.nOn[c]--;t.n[c][k]++;add(t);}}
        if(s.nOff[c]){static const int DR[4]={17,17,35,35},HH[4]={2,1,3,1};int nf=OV(NKF,AV(1,0,0),c);for(int e=0;e<4;e++)if((nf>>e&1)&&!cl[DR[e]]&&!s.occ[DR[e]]){outs.clear();slide(cl,s.occ,DR[e],HH[e],true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;t.nOff[c]--;place(t,c,o.cell);add(t);}}}
        if((c==1||c==3)&&s.nOff[c]&&!s.nOn[c]){S t=s;bool ok=true;
          if(c==1){if(!s.a){for(int k=0;k<3;k++)if(s.occ[L3[k]])ok=false;}else if(s.occ[35])ok=false;if(s.k1+s.k2>=PCAP||s.k1>=4)ok=false;if(ok){t.a^=1;t.p1=1;t.k1++;}}
          else{if(!s.b){for(int k=0;k<3;k++)if(s.occ[R3[k]])ok=false;}else if(s.occ[17])ok=false;if(s.k1+s.k2>=PCAP||s.k2>=4)ok=false;if(ok){t.b^=1;t.p2=1;t.k2++;}}
          if(ok){t.nOff[c]--;t.nOn[c]++;add(t);}}
        auto act=[&](int sg,int k,int nsa,int colx){
          auto take=[&](S&t){if(sg)t.sa=nsa;else t.n[c][k]--;};int av=sg?AV(0,1,0):AV(1,0,0);int ed=OK(ED,av,c,k),fg=OK(FLG,av,c,k);if(sg){ed=0;fg=0;for(int v=0;v<4;v++)if(av>>v&1){ed|=SHE[v][c][colx];fg|=SHF[v][c][colx];}}
          for(int j=0;j<KC[c];j++)if(ed>>j&1){S t=s;take(t);t.n[c][j]++;add(t);}
          if((fg&16)&&(c==1||c==3)){S t=s;take(t);t.nOff[c]++;add(t);}
          static const int DOOR[4]={17,17,35,35},HD[4]={2,1,3,1};
          for(int e=0;e<4;e++)if((fg>>e&1)&&!cl[DOOR[e]]&&!s.occ[DOOR[e]]){outs.clear();slide(cl,s.occ,DOOR[e],HD[e],true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;take(t);place(t,c,o.cell);add(t);}}
        };
        for(int k=0;k<KC[c];k++)if(s.n[c][k]>0)act(0,k,0,0);
        for(int col=0;col<2;col++)if(ARR_TOP[s.sa][col]==c)act(1,KS[c],ARR_EXI[s.sa][col],col);
      }
      // region moves
      for(int i=0;i<36;i++){int v=s.occ[i];if(v<1||v>4)continue;int c=v-1;uint8_t occ2[36];memcpy(occ2,s.occ,36);occ2[i]=0;
        for(int hd=0;hd<4;hd++){outs.clear();slide(cl,occ2,i,hd,false,c,outs);
          for(auto&o:outs){S t=s;t.occ[i]=0;
            if(o.t==0){if(o.cell==i)continue;place(t,c,o.cell);}
            else if(o.t==4||o.t==5){t.nOff[c]++;add(t);continue;}
            else{int avx=AV(0,0,1);int m=o.t==1?(o.cell==17?OV(EXLS,avx,c):OV(EXRS,avx,c)):(o.t==2?OV(EXLN,avx,c):OV(EXRN,avx,c));for(int k=0;k<KC[c];k++)if(m>>k&1){S u=t;u.n[c][k]++;add(u);}continue;}
            add(t);}}}
    }
    if(CAP&&nxt.size()>CAP){vector<tuple<int,Key,int>> v;v.reserve(nxt.size());for(size_t i=0;i<nxt.size();i++)v.push_back({hOf(unpack(nxt[i])),nxt[i],npar[i]});nth_element(v.begin(),v.begin()+CAP,v.end(),[](auto&x,auto&y){return get<0>(x)<get<0>(y);});nxt.clear();npar.clear();for(size_t i=0;i<CAP;i++){nxt.push_back(get<1>(v[i]));npar.push_back(get<2>(v[i]));}}
    if(CHK){printf(HIT?"HIT\n":"MISS\n");return 0;}
    g++;layer.swap(nxt);if(CAP){pars.push_back(npar);lays.push_back(layer);}fprintf(stderr,"cost %d states %zu total %zu\n",g,layer.size(),seen.size());
    if(found){printf("MIN COST %d\n",g);fflush(stdout);long idx=-1;for(size_t i=0;i<layer.size();i++)if(terminal(unpack(layer[i]))){idx=i;break;}
      if(idx<0){printf("terminal truncated\n");return 0;}
      vector<S> path;for(int d=g;d>=0;d--){path.push_back(unpack(lays[d][idx]));idx=pars[d][idx];}
      reverse(path.begin(),path.end());
      for(size_t d=0;d<path.size();d++){S&q=path[d];printf("%zu: ",d);for(int i=0;i<36;i++)if(q.occ[i])printf("%d@%d,%d=%d ",i,cxs[i],cys[i],q.occ[i]);printf("| H");for(int c=0;c<4;c++){for(int k=0;k<10;k++)printf("%d",q.n[c][k]);printf("n%d%d.",q.nOff[c],q.nOn[c]);}printf(" k%d%d f%d\n",q.k1,q.k2,q.fl);}
      return 0;}
  }
  printf("bound %d: no solution with cost <= %d\n",B,B);return 0;}
