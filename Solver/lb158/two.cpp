// Two-wing relaxed game for 15.8. Cells 0..17 left region, 18..35 right region (mirror x->15-x). Colors R,G,B,Y=0..3.
#include <bits/stdc++.h>
using namespace std;
typedef unsigned long long u64;
struct S{uint8_t occ[36];uint8_t pA[4],pU[4],pV[4],nOff[4],nOn[4];uint8_t a,b,p1,p2;};
struct Key{u64 w0,w1,w2;bool operator==(const Key&o)const{return w0==o.w0&&w1==o.w1&&w2==o.w2;}};
struct KH{size_t operator()(const Key&k)const{u64 h=k.w0*0x9E3779B97F4A7C15ULL;h^=(k.w1+0x7F4A7C15ULL)*0xC2B2AE3D27D4EB4FULL;h^=(k.w2+0x165667B19E3779F9ULL)*0x94D049BB133111EBULL;return h^(h>>29);}};
static Key pack(const S&s){Key k{0,0,0};for(int i=0;i<16;i++)k.w0|=(u64)s.occ[i]<<(4*i);for(int i=16;i<32;i++)k.w1|=(u64)s.occ[i]<<(4*(i-16));for(int i=32;i<36;i++)k.w2|=(u64)s.occ[i]<<(4*(i-32));
  for(int c=0;c<4;c++){u64 f=s.pA[c]|(s.pU[c]<<2)|(s.pV[c]<<4)|(s.nOff[c]<<6)|(s.nOn[c]<<8);k.w2|=f<<(16+10*c);}
  k.w2|=(u64)s.a<<56|(u64)s.b<<57|(u64)s.p1<<58|(u64)s.p2<<59;return k;}
static S unpack(const Key&k){S s;for(int i=0;i<16;i++)s.occ[i]=(k.w0>>(4*i))&15;for(int i=16;i<32;i++)s.occ[i]=(k.w1>>(4*(i-16)))&15;for(int i=32;i<36;i++)s.occ[i]=(k.w2>>(4*(i-32)))&15;
  for(int c=0;c<4;c++){u64 f=(k.w2>>(16+10*c))&1023;s.pA[c]=f&3;s.pU[c]=(f>>2)&3;s.pV[c]=(f>>4)&3;s.nOff[c]=(f>>6)&3;s.nOn[c]=(f>>8)&3;}
  s.a=(k.w2>>56)&1;s.b=(k.w2>>57)&1;s.p1=(k.w2>>58)&1;s.p2=(k.w2>>59)&1;return s;}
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
      if(cur==17&&hd==3){out.push_back({1,0});if(color==1)out.push_back({4,0});
        if(!closed[35]&&!occ[35])slide(closed,occ,35,3,true,color,out);
        slide(closed,occ,17,2,true,color,out);return;}
      if(cur==17&&hd==0){out.push_back({2,0});return;}
      if(cur==35&&hd==2){out.push_back({1,0});if(color==3)out.push_back({5,0});
        if(!closed[17]&&!occ[17])slide(closed,occ,17,2,true,color,out);
        slide(closed,occ,35,3,true,color,out);return;}
      if(cur==35&&hd==0){out.push_back({3,0});return;}
      break;}}
  if(moved)out.push_back({0,cur});}
static void computeClosed(const S&s,bool*cl){for(int i=0;i<36;i++)cl[i]=false;if(s.a)for(int k=0;k<3;k++)cl[L3[k]]=true;if(s.b)for(int k=0;k<3;k++)cl[R3[k]]=true;if(!s.b)cl[17]=true;if(!s.a)cl[35]=true;}
static int hOf(const S&s){int h=0;for(int c=0;c<4;c++)h+=2*s.pA[c]+s.pU[c]+s.pV[c]+2*s.nOff[c]+3*s.nOn[c];
  for(int i=0;i<36;i++)if(s.occ[i]>=1&&s.occ[i]<=4)h++;
  int n1=s.nOff[1]+s.nOn[1],n2=s.nOff[3]+s.nOn[3];
  auto pitEmpty=[&](int base){static const int pc[6]={0,1,5,6,10,11};for(int k=0;k<6;k++){int v=s.occ[base+pc[k]];if(v>=1&&v<=4)return false;}return true;};
  if(!s.p1)h+=n1?2:3;else if(s.a&&(s.occ[0]!=5||s.occ[10]!=7)&&pitEmpty(0))h+=n1?2:3;
  if(!s.p2)h+=n2?2:3;else if(s.b&&(s.occ[18]!=5||s.occ[28]!=7)&&pitEmpty(18))h+=n2?2:3;
  return h;}
static bool terminal(const S&s){for(int c=0;c<4;c++)if(s.occ[goalL[c]]!=5+c||s.occ[goalR[c]]!=5+c)return false;return true;}
static void place(S&t,int c,int cell){t.occ[cell]=(cell==goalL[c]||cell==goalR[c])?5+c:1+c;}
int main(int argc,char**argv){int B=atoi(argv[1]);
  memset(idxAt,-1,sizeof idxAt);
  for(int i=0;i<18;i++){int x,y;if(i<15){x=2+i/5;y=1+i%5;}else{x=2+(i-15);y=6;}cxs[i]=x;cys[i]=y;cxs[i+18]=15-x;cys[i+18]=y;}
  for(int i=0;i<36;i++)idxAt[cxs[i]][cys[i]]=i;
  S s0;memset(&s0,0,sizeof s0);for(int c=0;c<4;c++)s0.pA[c]=2;
  unordered_set<Key,KH> seen;seen.reserve(1<<24);vector<Key> layer{pack(s0)};seen.insert(layer[0]);int g=0;
  while(!layer.empty()&&g<B){vector<Key> nxt;bool found=false;
    auto add=[&](const S&t){if(g+1+hOf(t)>B)return;Key k=pack(t);if(seen.insert(k).second){nxt.push_back(k);if(terminal(t))found=true;}};
    for(const Key&kk:layer){S s=unpack(kk);bool cl[36];computeClosed(s,cl);vector<Out> outs;
      // category changes, nook enter/leave/press
      for(int c=0;c<4;c++){
        if(s.pA[c]){S t=s;t.pA[c]--;t.pU[c]++;add(t);t=s;t.pA[c]--;t.pV[c]++;add(t);
          if(c==1||c==3){t=s;t.pA[c]--;t.nOff[c]++;add(t);}}
        if(s.pU[c]){S t=s;t.pU[c]--;t.pA[c]++;add(t);t=s;t.pU[c]--;t.pV[c]++;add(t);}
        if(s.pV[c]){S t=s;t.pV[c]--;t.pA[c]++;add(t);t=s;t.pV[c]--;t.pU[c]++;add(t);}
        if(s.nOff[c]){S t=s;t.nOff[c]--;t.pA[c]++;add(t);}
        if(s.nOn[c]){S t=s;t.nOn[c]--;t.nOff[c]++;add(t);}
        if((c==1||c==3)&&s.nOff[c]&&!s.nOn[c]){S t=s;bool ok=true;
          if(c==1){if(!s.a){for(int k=0;k<3;k++)if(s.occ[L3[k]])ok=false;}else if(s.occ[35])ok=false;if(ok){t.a^=1;t.p1=1;}}
          else{if(!s.b){for(int k=0;k<3;k++)if(s.occ[R3[k]])ok=false;}else if(s.occ[17])ok=false;if(ok){t.b^=1;t.p2=1;}}
          if(ok){t.nOff[c]--;t.nOn[c]++;add(t);}}
        // entries from A (pA or nOff)
        for(int src=0;src<2;src++){bool has=src==0?s.pA[c]>0:s.nOff[c]>0;if(!has)continue;
          if(!cl[17]&&!s.occ[17]){outs.clear();slide(cl,s.occ,17,2,true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;if(src==0)t.pA[c]--;else t.nOff[c]--;place(t,c,o.cell);add(t);}}
          if(!cl[35]&&!s.occ[35]){outs.clear();slide(cl,s.occ,35,3,true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;if(src==0)t.pA[c]--;else t.nOff[c]--;place(t,c,o.cell);add(t);}}}
        if(s.pU[c]&&!cl[17]&&!s.occ[17]){outs.clear();slide(cl,s.occ,17,1,true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;t.pU[c]--;place(t,c,o.cell);add(t);}}
        if(s.pV[c]&&!cl[35]&&!s.occ[35]){outs.clear();slide(cl,s.occ,35,1,true,c,outs);for(auto&o:outs)if(o.t==0){S t=s;t.pV[c]--;place(t,c,o.cell);add(t);}}
      }
      // region moves
      for(int i=0;i<36;i++){int v=s.occ[i];if(v<1||v>4)continue;int c=v-1;uint8_t occ2[36];memcpy(occ2,s.occ,36);occ2[i]=0;
        for(int hd=0;hd<4;hd++){outs.clear();slide(cl,occ2,i,hd,false,c,outs);
          for(auto&o:outs){S t=s;t.occ[i]=0;
            if(o.t==0){if(o.cell==i)continue;place(t,c,o.cell);}
            else if(o.t==1)t.pA[c]++;else if(o.t==2)t.pU[c]++;else if(o.t==3)t.pV[c]++;else t.nOff[c]++;
            add(t);}}}
    }
    g++;layer.swap(nxt);fprintf(stderr,"cost %d states %zu total %zu\n",g,layer.size(),seen.size());
    if(found){printf("bound %d: MIN COST %d\n",B,g);return 0;}
  }
  printf("bound %d: no solution with cost <= %d\n",B,B);return 0;}
