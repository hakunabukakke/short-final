// The country on the area map, drawn on the graphics chip at the full sharpness of the screen, however close you look.
// Where things lie comes from survey() in area.js as two small tables of distances and heights; edges are cut from those per pixel.
import { survey, fbm } from '../area.js';
const SPAN = 300, HALF = SPAN / 2, M = 384, RV = 1536, REL = 2048, F16 = v => { // a number as a half float
  if (!v) return 0; const s = v < 0 ? 0x8000 : 0; v = Math.abs(v); const e = Math.floor(Math.log2(v)); if (e < -14) return s; return s | (e + 15) << 10 | Math.min(1023, Math.round((v / 2 ** e - 1) * 1024)); };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
// ground, second tone, seven kinds of field, wood, how much is farmed
const LAND = {
  prairie: ['#80835a', '#6c754c', ['#7b7e55', '#667149', '#938c62', '#58683f', '#a3986d', '#74684f', '#717b52'], '#364630', .88],
  farm: ['#6f7a46', '#667141', ['#65753f', '#7f844d', '#5a6c3b', '#90885a', '#717c49', '#7f6f50', '#637040'], '#33472b', .82],
  forest: ['#626f42', '#56643b', ['#747d4b', '#838657', '#66743f', '#8b865a', '#6c7846', '#7b704f', '#5f6d3e'], '#304529', .34],
  desert: ['#b3966f', '#9c7d5b', ['#64733f', '#72804a', '#8c7c55', '#5a6a3c', '#a08a62', '#7b8450', '#957e5a'], '#6d6a47', .10],
  swamp: ['#6a7747', '#5b6a40', ['#738049', '#62723f', '#83875a', '#586a3b', '#6d7a45', '#7a7a50', '#66763f'], '#31482c', .42],
};
const VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
// tiling textures: r, g rolling noise, b ridges, a tree crowns seen from above
const NOISE = `#version 300 es
precision highp float; precision highp int; out vec4 o; uniform float uN;
uint H(ivec2 p,int s){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+uint(s)*1274126177u; h=(h^(h>>13))*1274126177u; h=(h^(h>>15))*2246822519u; return h^(h>>16); }
float r1(ivec2 p,int s){ return float(H(p,s)&0xffffffu)/16777215.0; }
vec2 gr(ivec2 p,int s){ float a=r1(p,s)*6.2831853; return vec2(cos(a),sin(a)); }
float pn(vec2 p,int per,int s){ ivec2 i=ivec2(floor(p)); vec2 f=p-vec2(i), u=f*f*f*(f*(f*6.0-15.0)+10.0); ivec2 a=i%per, b=(i+1)%per;
  return mix(mix(dot(gr(a,s),f),dot(gr(ivec2(b.x,a.y),s),f-vec2(1,0)),u.x),mix(dot(gr(ivec2(a.x,b.y),s),f-vec2(0,1)),dot(gr(b,s),f-1.0),u.x),u.y)*1.41; }
float fb(vec2 p,int per,int s){ float v=0.0,a=0.5; for(int i=0;i<7;i++){ v+=a*pn(p*float(per),per,s+i); a*=0.52; per*=2; } return v; }
void main(){ vec2 p=gl_FragCoord.xy/uN; float R=0.0,a=0.55,w=1.0; int per=6; for(int i=0;i<6;i++){ float v=1.0-abs(pn(p*float(per),per,40+i))*1.7; v=max(v,0.0); v*=v*w; w=clamp(v*1.8,0.0,1.0); R+=v*a; a*=0.52; per*=2; }
  vec2 q=p*64.0; ivec2 c=ivec2(floor(q)); float best=0.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 k=c+ivec2(i,j), m=(k+64)%64; vec2 at=vec2(k)+0.5+(vec2(r1(m,7),r1(m,8))-0.5)*0.85; float rad=0.52+0.42*r1(m,9); float d=length(q-at)/rad; best=max(best,sqrt(max(0.0,1.0-d*d))*(0.55+0.45*r1(m,10))); }
  o=vec4(clamp(0.5+fb(p,4,1)*0.78,0.0,1.0),clamp(0.5+fb(p,5,20)*0.78,0.0,1.0),clamp(R,0.0,1.0),best); }`;
// heights with the fine ridges added, packed into two bytes
const HGT = `#version 300 es
precision highp float; uniform highp sampler2D uT; uniform sampler2D uN; uniform float uSz,uRough; out vec4 o;
vec4 cu(float x){ float a=x*x,b=a*x; return vec4(-b+3.0*a-3.0*x+1.0,3.0*b-6.0*a+4.0,-3.0*b+3.0*a+3.0*x+1.0,b)/6.0; }
float bic(vec2 p){ vec2 q=p*${M}.0-0.5,i=floor(q),f=q-i; vec4 X=cu(f.x),Y=cu(f.y); vec2 g0=vec2(X.x+X.y,Y.x+Y.y),g1=vec2(X.z+X.w,Y.z+Y.w),h0=vec2(X.y,Y.y)/g0-0.5,h1=vec2(X.w,Y.w)/g1+1.5; vec2 a=(i+h0)/${M}.0,b=(i+h1)/${M}.0; 
  return (texture(uT,a).r*g0.x+texture(uT,vec2(b.x,a.y)).r*g1.x)*g0.y+(texture(uT,vec2(a.x,b.y)).r*g0.x+texture(uT,b).r*g1.x)*g1.y; }
void main(){ vec2 p=gl_FragCoord.xy/uSz, w=(p-0.5)*${SPAN}.0; vec2 bend=(texture(uN,w/47.0).rg-0.5)*3.0; float h=bic(p); float m=smoothstep(0.22,0.75,h);
  h+=m*((texture(uN,(w+bend)/27.0).b-0.42)*0.42+(texture(uN,(w-bend)/11.0+0.3).b-0.42)*0.20+(texture(uN,w/4.3).b-0.42)*0.075);
  h+=(1.0-m)*uRough*((texture(uN,(w+bend)/52.0+0.1).r-0.5)*0.34+(texture(uN,(w+bend)/19.0).b-0.4)*0.10+(texture(uN,w/7.0).g-0.5)*0.05);
  float v=clamp((h+0.5)/3.0,0.0,1.0)*65535.0, a=floor(v/256.0); o=vec4(a/255.0,(v-a*256.0)/255.0,0.0,1.0); }`;
// sunlight falling on it, how open it is to the sky, slope, height
const RELIEF = `#version 300 es
precision highp float; uniform highp sampler2D uH; uniform float uSz; out vec4 o; const float KM=${SPAN}.0/${REL}.0, K=4.6;
float h(ivec2 p){ vec4 t=texelFetch(uH,clamp(p,ivec2(0),ivec2(uSz)-1),0); return (floor(t.r*255.0+0.5)*256.0+t.g*255.0)/65535.0*3.0-0.5; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float c=h(p); vec2 g=vec2(h(p+ivec2(1,0))-h(p-ivec2(1,0)),h(p+ivec2(0,1))-h(p-ivec2(0,1)))*K/(2.0*KM);
  float ring=0.0; for(int i=0;i<8;i++){ float a=float(i)*0.785398; ring+=max(h(p+ivec2(vec2(cos(a),sin(a))*7.0))-c,0.0)*0.6+max(h(p+ivec2(vec2(cos(a),sin(a))*18.0))-c,0.0)*0.4; } float ao=1.0/(1.0+ring*0.62);
  float sun=1.0; vec2 d=normalize(vec2(-0.72,-0.70)); for(int i=1;i<=30;i++){ float s=float(i)*1.6; float up=(h(p+ivec2(d*s))-c)*K-s*KM*0.78; sun=min(sun,1.0-clamp(up/(0.10+s*KM*0.10),0.0,1.0)); }
  float dl=max(dot(normalize(vec3(-g,1.0)),normalize(vec3(-0.50,-0.49,0.72))),0.0)/0.72; o=vec4(clamp(dl*mix(1.0,sun,0.86)*0.6,0.0,1.0),ao,clamp(length(g)*0.4,0.0,1.0),clamp((c+0.5)/3.0,0.0,1.0)); }`;
const FS = `#version 300 es
precision highp float; precision highp int; out vec4 o;
uniform highp sampler2D uT; uniform sampler2D uN,uR,uS; uniform vec2 uView,uC; uniform float uZ,uZf,uTime,uNight,uRough,uFarm,uWoods,uKind,uCoast,uWarm,uSnowK,uCover,uDark,uFogA,uFlash,uGlow; uniform vec2 uWind; uniform vec3 uAmb,uGa,uGb,uWd,uFogC,uF[7]; uniform vec4 uSea; uniform vec2 uOff;
uint H(ivec2 p,int s){ uint h=uint(p.x)*374761393u+uint(p.y)*668265263u+uint(s)*1274126177u; h=(h^(h>>13))*1274126177u; h=(h^(h>>15))*2246822519u; return h^(h>>16); }
float r1(ivec2 p,int s){ return float(H(p,s)&0xffffffu)/16777215.0; }
float lum(vec3 c){ return dot(c,vec3(0.3,0.6,0.1)); }
float cut(float v,float px){ return clamp(v/px+0.5,0.0,1.0); }
const mat2 A1=mat2(0.825,0.565,-0.565,0.825), A2=mat2(0.622,-0.783,0.783,0.622), A3=mat2(-0.323,0.946,-0.946,-0.323);   // turned three ways, so that no repeat ever lines up
float woods(vec2 w,float m,float extra){ return (m-0.5)*1.55+(texture(uN,(A2*w-uOff)/37.0).g-0.5)*0.62+(texture(uN,(A1*w+uOff)/9.7).r-0.5)*0.36+extra; }
float clouds(vec2 w,float f){ vec2 q=A1*(w-uWind); float a=texture(uN,q/210.0).r*0.50+texture(uN,q/74.0+uTime*0.0006).g*0.32+texture(uN,q/23.0-uTime*0.0009).r*0.16; float e=texture(uN,q/8.6+0.4).g-0.5; float t=0.70-uCover*0.44; return smoothstep(t,t+0.15*f,a+e*0.050); }
void main(){
  vec2 w=uC+(gl_FragCoord.xy-uView*0.5)*vec2(1.0,-1.0)/uZ, p=w/${SPAN}.0+0.5; float px=1.0/uZ, pf=1.0/uZf; // pf: at full sharpness, so that nothing changes tone while the map moves
  vec4 n1=texture(uN,(A1*w+uOff)/67.0), n2=texture(uN,(A2*w-uOff)/17.3), n3=texture(uN,A3*w/4.1), n4=texture(uN,A1*w/0.97);
  vec4 T=texture(uT,p); vec4 S=texture(uS,p); float h=S.a*3.0-0.5;
  vec4 qx=texture(uR,p+vec2((n3.r-0.5)*0.0012,(n3.g-0.5)*0.0012)); float riv=(qx.r*2.6-2.0);
  // water: positive kilometres in from the shore
  float z=T.g+(n2.r-0.5)*2.7+(n3.g-0.5)*0.95+(n4.r-0.5)*0.20; if(uKind>3.5){ float b=texture(uN,(A3*w+uOff)/41.0).g*0.42+texture(uN,(A2*w)/15.1).r*0.58+0.10*(n3.r-0.5)+(T.a-0.5)*0.35; z=max(z,(b-0.70)*7.0); }
  float flat_=1.0-smoothstep(0.24,0.40,h), slope=S.b/0.4;
  // woods, thicker by the rivers and on the lower mountains, never quite up to the field
  float near=smoothstep(26.0,14.0,length(w)), ex=(uWoods-0.5)*0.62-0.10+0.16*smoothstep(-1.5,-0.1,riv)*(1.0-0.5*step(2.5,uKind)*step(uKind,3.5))+0.50*smoothstep(0.22,0.66,h+(n2.r-0.5)*0.34)*(uKind>2.5&&uKind<3.5?0.35:1.0)-0.55*smoothstep(0.86,1.06,h+(n3.r-0.5)*0.12)-0.20*near;
  float cs=uZ<13.0?11.0:uZ<26.0?6.5:4.0; vec2 cw=w/14.0; float crown=texture(uN,cw).a, wv=woods(w,T.b,ex), wd=cut(wv+(crown-0.45)*0.075,0.02+px*0.02); float sh=cut(woods(w-vec2(0.10,0.10),T.b,ex)+(texture(uN,(w-vec2(0.10,0.10))/14.0).a-0.45)*0.075,0.03);
  // open land: a patchwork of lots, square to the compass on the prairie, turned from district to district elsewhere
  vec3 c=mix(uGa,uGb,smoothstep(0.30,0.70,n2.r*0.6+n1.g*0.4)); c*=0.90+0.22*n3.r;
  { vec2 u=w+uOff; int ds=0; if(uKind>0.5){ vec2 v=(u+(n2.rg-0.5)*5.0)/16.0; ivec2 b=ivec2(floor(v)); float bd=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 k=b+ivec2(i,j); vec2 a=vec2(k)+vec2(r1(k,61),r1(k,62)); float d=dot(a-v,a-v); if(d<bd){ bd=d; ds=int(H(k,63)&1023u); } } float t=(float(ds)/1023.0-0.5)*1.3; u=vec2(u.x*cos(t)+u.y*sin(t),u.y*cos(t)-u.x*sin(t)); }
    vec2 s=vec2(uKind<0.5?3.3:2.9), k=floor(u/s), f=u/s-k; ivec2 id=ivec2(k); float r=r1(id,71+ds);
    for(int i=0;i<4;i++){ if(r<0.16*float(i)) break; r=fract(r*7.31+0.137); if(s.x>s.y*1.3||(s.x>=s.y*0.8&&r<0.5)){ s.x*=0.5; float q=step(0.5,f.x); f.x=f.x*2.0-q; id=ivec2(id.x*2+int(q),id.y+17*i); } else { s.y*=0.5; float q=step(0.5,f.y); f.y=f.y*2.0-q; id=ivec2(id.x+31*i,id.y*2+int(q)); } r=r1(id,72+ds+i); }
    float a=r1(id,81+ds), b=r1(id,82+ds), farmed=clamp((uFarm+0.14-T.a*0.75-n2.g*0.25+0.10*b)*9.0,0.0,1.0)*flat_*(1.0-smoothstep(0.10,0.34,slope)); 
    vec3 fc=uF[int(a*6.999)]; if(uKind<0.5&&b>0.955) fc=vec3(0.62,0.59,0.30); fc=mix(fc,vec3(0.62,0.52,0.32),0.45*uSea.z*step(0.35,b)); fc=mix(fc,vec3(0.45,0.51,0.29),0.32*uSea.x); fc=mix(fc,vec3(0.45,0.40,0.30),0.30*uSea.w);
    vec2 e2=min(f,1.0-f)*s; float e=min(e2.x,e2.y); bool long_=s.x>s.y; float along=long_?f.y*s.y:f.x*s.x; 
    if(b>0.60&&b<0.72&&(uKind<0.5||(uKind>2.5&&uKind<3.5))&&abs(s.x-s.y)<0.1&&s.x>1.3){ float d=length(f-0.5)*s.x; fc=mix(uGa*0.95,fc*vec3(0.80,0.95,0.78),cut(s.x*0.47-d,px)); }
    float rows=sin(along*mix(46.0,30.0,b)); fc*=1.0+0.045*rows*clamp(1.0-pf*34.0,0.0,1.0); fc*=0.90+0.17*b+0.10*(n3.g-0.5)+0.10*(n4.g-0.5)*clamp(1.0-pf*8.0,0.0,1.0);
    fc=mix(fc,mix(uF[0],uF[1],0.45)*(0.93+0.14*n1.g),0.06+0.46*smoothstep(0.035,0.10,pf));   // from far off the lots run together
    c=mix(c,fc,farmed*0.88); float wide=uKind<0.5?0.030:0.050, ln=cut(wide-e,px)*min(1.0,wide*2.0/pf); vec3 lc=uKind<0.5?vec3(0.62,0.58,0.45):uWd*1.15; c=mix(c,lc,ln*farmed*clamp(1.35-pf*8.0,0.25,1.0)*(uKind<0.5?0.45:0.70*step(0.30,texture(uN,w/9.0).g+0.1*b)));
    if(uKind<0.5||uKind==1.0){ float row=step(0.90,r1(id,83)); float side=r1(id,84)<0.5?f.y*s.y:f.x*s.x; float tr=cut(0.075-side+(crown-0.5)*0.10,px)*row*farmed*clamp(1.5-pf*11.0,0.0,1.0); c=mix(c,uWd*(0.75+0.7*crown),tr*0.9); } }
  // seasons on open ground
  { float L=lum(c); c=mix(c,L*vec3(1.16,1.05,0.76),0.35*uSea.z+0.45*uSea.w); }
  c*=1.0-0.34*sh*(1.0-wd);
  // the trees themselves: every crown lit from the north west
  { float a=texture(uN,cw+vec2(0.0030)).a, bmp=(a-crown); vec3 t=uWd*(0.74+0.50*crown+0.42*(n2.g-0.5)); float id=n3.b; if(uSea.z>0.01&&h<0.5) t=mix(t,mix(vec3(0.52,0.34,0.17),vec3(0.50,0.41,0.20),step(0.45,id)),uSea.z*(uWarm>0.5?0.15:0.50)*smoothstep(0.25,0.6,n2.b+n3.r*0.4)); t*=clamp(1.0+bmp*1.15,0.45,1.55); if(uSnowK>0.0) t=mix(t,vec3(0.80,0.84,0.90),0.30*uSnowK*crown); c=mix(c,t,wd); }
  // sand or reeds along the water
  { float sand=uCoast*smoothstep(-3.5,-1.5,T.g); float e=cut(z+0.30+0.35*n3.r,px+0.05); c=mix(c,mix(vec3(0.42,0.43,0.29),vec3(0.72,0.67,0.52),sand),e*0.8); }
  { float bank=cut(riv+0.20,px+0.06); c=mix(c,uKind>2.5&&uKind<3.5?vec3(0.42,0.47,0.28):vec3(0.35,0.41,0.25),bank*0.55); }
  // bare rock above the trees, snow above that
  { float ro=uKind>2.5&&uKind<3.5?0.42:0.64, rk=clamp((h-ro+(n3.b-0.4)*0.22)*5.0,0.0,1.0)*(0.55+0.45*smoothstep(0.15,0.6,slope))*(1.0-wd*0.75); vec3 rc=uKind>2.5&&uKind<3.5?mix(vec3(0.60,0.40,0.29),vec3(0.70,0.51,0.37),n3.b):mix(vec3(0.40,0.385,0.36),vec3(0.54,0.52,0.49),n3.b*0.7+n4.b*0.5); if(uKind>2.5&&uKind<3.5) rc*=0.88+0.22*step(0.5,fract(h*13.0+n2.r*0.7)); c=mix(c,rc,rk);
    float cap=(uKind>2.5&&uKind<3.5?9.0:uWarm>0.3?1.30:1.17)-0.30*uSea.w*uSnowK-0.12*uSea.x-0.05*uSea.z; float sn=cut(h-cap-(slope-0.45)*0.16+(n3.r-0.5)*0.16+(n4.g-0.5)*0.05,0.06+px*1.1); c=mix(c,vec3(0.90,0.93,0.97),sn*0.95); }
  // winter
  if(uSnowK>0.01){ float k=clamp(uSnowK*(1.25-0.62*wd)-(n2.g*0.35+n3.r*0.22)+0.18,0.0,1.0); c=mix(c,vec3(0.82,0.86,0.92)*(0.92+0.13*n3.r),k*0.76*(1.0-wd*0.55)); }
  // light on the land
  float ao=S.g, mt=smoothstep(0.20,0.6,h), dl=S.r/0.6; dl*=1.0+mt*((n4.r-texture(uN,A1*(w+vec2(0.035))/0.97).r)*1.5*clamp(1.0-pf*8.0,0.0,1.0)+(n3.b-texture(uN,A3*(w+vec2(0.10))/4.1).b)*0.8);
  float bright=1.0-uDark*0.6, li=mix(0.90,0.47+0.54*dl,bright); li=mix(1.0,li,mix(0.72-0.30*uSnowK,1.0,mt)); li*=0.45+0.55*ao; vec3 shc=mix(mix(vec3(0.80,0.90,1.14),vec3(0.95),uNight*0.8),vec3(1.02,1.0,0.97),clamp(dl,0.0,1.0)); c*=li*shc;
  // rivers, lakes, sea
  { float rw=cut(riv,px), lk=cut(z,px+0.012), wt=max(rw*(1.0-smoothstep(0.9,1.15,h)),lk); if(wt>0.0){ float d=lk>0.0?clamp(z/(uCoast>0.5?15.0:6.0)+(n2.g-0.5)*0.35,0.0,1.0):0.35; vec3 sc=mix(uWarm>0.5?vec3(0.40,0.60,0.62):vec3(0.34,0.47,0.52),mix(vec3(0.150,0.265,0.420),vec3(0.115,0.225,0.395),n1.r),sqrt(d)); float t=uTime*0.012; float a=texture(uN,w/4.1+vec2(t,t*0.6)).g, b=texture(uN,w/1.7-vec2(t*1.3,-t)).r; sc*=0.92+0.20*(n2.r-0.5)+0.16*(a-0.5); sc+=vec3(0.10,0.13,0.16)*smoothstep(0.62,0.84,a*0.5+b*0.5+0.06)*clamp(1.0-pf*3.0,0.15,1.0)*(1.0-uDark);
      if(uCoast>0.5&&lk>0.5){ float fm=smoothstep(0.55,0.0,z)*smoothstep(0.30,0.62,b*0.6+a*0.4+0.10*sin(z*22.0-uTime*0.6)); sc=mix(sc,vec3(0.80,0.86,0.88),fm*0.55); }
      if(uSnowK>0.55&&uCoast<0.5) sc=mix(sc,vec3(0.72,0.78,0.84)*(0.90+0.2*n3.r),0.75*smoothstep(0.55,0.9,uSnowK)*(1.0-0.6*rw)); c=mix(c,sc,wt); } }
  // clouds and what they shade
  float f=1.0+uDark*1.3, cd=clouds(w,f), cs2=clouds(w-vec2(2.6,2.9),f*1.5); c*=1.0-0.42*cs2*(1.0-uDark*0.6);
  // night: moonlight, and the glow over the field
  float L=lum(c); vec3 cn=mix(c,L*vec3(0.94,0.98,1.32),0.60*uNight)*uAmb; float gd=length(w)/17.0; cn+=c*vec3(1.05,0.70,0.36)*uNight*uGlow*exp(-gd*gd*1.9)*0.75;
  { float li2=clamp(0.80+(cd-clouds(w-vec2(1.1,1.1),f))*0.55+(texture(uN,(w-uWind)/12.0).r-0.5)*0.30,0.45,1.06); vec3 cc=mix(vec3(0.66,0.70,0.78),vec3(0.99,0.98,0.96),li2)*(1.0-0.34*uDark); cn=mix(cn,cc*mix(uAmb,vec3(lum(uAmb)),0.65)*mix(1.0,0.62,uNight),cd*(0.78-0.44*uNight)*(1.0-0.40*uDark)); }
  L=lum(cn); cn=mix(vec3(L),cn,0.97); cn=mix(cn,cn*cn*(3.0-2.0*cn),0.16*(1.0-uNight));
  if(uFogA>0.004){ float n=texture(uN,(w-uWind)/140.0).r*0.6+texture(uN,(w-uWind)/52.0).g*0.4; cn=mix(cn,uFogC,clamp(uFogA*(0.35+0.9*smoothstep(0.3,0.7,n)),0.0,0.80)); }
  float dz=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5; o=vec4(clamp(cn+uFlash,0.0,1.0)+dz/255.0,1.0); }`;

const COPY = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform vec2 uOut; out vec4 o; void main(){ o=texture(uSrc,gl_FragCoord.xy*uOut); }`;
export class Land {
  constructor(R) { this.R = R; this.gen = -1; this.key = ''; this.ready = false; this.wind = [0, 0]; this.cover = null; }
  // the tables for one airport's country, a few rows at a time so the game never stutters. all: finish now
  survey(q, seed, all) {
    const key = seed + ':' + (q.name || ''); if (this.want !== key) { this.want = key; this.V = survey(q, seed); this.q = q; this.seed = seed; this.row = 0; this.tab = new Uint16Array(M * M * 4); this.ready = false; }
    if (this.row >= M) return; const t0 = performance.now(), S = seed % 997, V = this.V, D = this.tab, mk = SPAN / M; while (this.row < M && (all || performance.now() - t0 < 4)) { const j = this.row++, y = (j + .5) * mk - HALF; for (let i = 0; i < M; i++) { const x = (i + .5) * mk - HALF, o = (j * M + i) * 4; D[o] = F16(V.hill(x, y)); D[o + 1] = F16(Math.max(-30, Math.min(60, Math.max(V.sea(x, y), V.lake(x, y) * 1.6)))); const wx = (fbm(x / 21, y / 21 + S, 441, 2) - .5) * 26, wy = (fbm(x / 21 + S, y / 21, 451, 2) - .5) * 26, a = x * .85 + y * .53 + wx, b = y * .85 - x * .53 + wy; D[o + 2] = F16(fbm(a / 30 + S, b / 30, 401, 4)); D[o + 3] = F16(fbm(b / 43, a / 43 + S, 431, 4)); } }
    if (this.row >= M) this.rivers();
  }
  rivers() { // kilometres in from the bank, from -2 to .6, in a byte
    const D = this.riv = new Uint8Array(RV * RV), k = RV / SPAN; for (const L0 of this.V.rivers) { let P = L0; for (let e = 0; e < 2; e++) { const Q = [P[0]]; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; Q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } Q.push(P[P.length - 1]); P = Q; } const n = P.length;
      for (let i = 0; i < n - 1; i++) { const a = P[i], b = P[i + 1], hw = .16 + .24 * i / n, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9, r = 2 + hw, x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r + HALF) * k)), x1 = Math.min(RV - 1, Math.ceil((Math.max(a[0], b[0]) + r + HALF) * k)), y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r + HALF) * k)), y1 = Math.min(RV - 1, Math.ceil((Math.max(a[1], b[1]) + r + HALF) * k));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = (x + .5) / k - HALF - a[0], Y = (y + .5) / k - HALF - a[1], t = Math.max(0, Math.min(1, (X * dx + Y * dy) / l)), d = hw - Math.hypot(X - dx * t, Y - dy * t), v = Math.round((d + 2) / 2.6 * 255); if (v > D[y * RV + x]) D[y * RV + x] = v; } } }
  }
  tex(unit, w, h, inner, fmt, type, data, o = {}) { const gl = this.R.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, data); const F = o.near ? gl.NEAREST : gl.LINEAR, W = o.wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE; for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : F], [gl.TEXTURE_MAG_FILTER, F], [gl.TEXTURE_WRAP_S, W], [gl.TEXTURE_WRAP_T, W]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; }
  into(t, w, p, set, mip) { const gl = this.R.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, w, w); gl.useProgram(p.p); set(p.u); gl.bindVertexArray(this.R.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); if (mip) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); } }
  use(unit, t, loc) { const gl = this.R.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); }
  build() {
    const R = this.R, gl = R.gl; for (const f of [gl.DEPTH_TEST, gl.BLEND, gl.STENCIL_TEST]) gl.disable(f); gl.colorMask(true, true, true, true);
    if (this.gen !== R.gen) { this.gen = R.gen; this.key = ''; this.tT = this.tR = this.tS = null; this.P = R.prog(VS, FS); this.C = R.prog(VS, COPY); const n = this.R.touch ? 1024 : 1024, p = R.prog(VS, NOISE); this.tN = this.tex(7, n, n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { wrap: 1, mip: 1 }); this.into(this.tN, n, p, u => gl.uniform1f(u.uN, n), true); gl.deleteProgram(p.p); }
    if (this.key === this.want) return; this.key = this.want; for (const k of ['tT', 'tR', 'tS']) if (this[k]) gl.deleteTexture(this[k]);
    this.tT = this.tex(7, M, M, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, this.tab); this.tR = this.tex(7, RV, RV, gl.R8, gl.RED, gl.UNSIGNED_BYTE, this.riv);
    const A = R.prog(VS, HGT), B = R.prog(VS, RELIEF), H = this.tex(7, REL, REL, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { near: 1 }); this.into(H, REL, A, u => { this.use(10, this.tT, u.uT); this.use(11, this.tN, u.uN); gl.uniform1f(u.uSz, REL); gl.uniform1f(u.uRough, this.q.rough); });
    this.tS = this.tex(7, REL, REL, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, {}); this.into(this.tS, REL, B, u => { this.use(10, H, u.uH); gl.uniform1f(u.uSz, REL); }); gl.deleteTexture(H); gl.deleteProgram(A.p); gl.deleteProgram(B.p); this.ready = true;
  }
  // cam: middle in km and css pixels per km
  draw(game, cam, dt) {
    const R = this.R, gl = R.gl, st = game.state, q = this.q; if (!R.ok || gl.isContextLost()) return false; R.time += dt; R.resize(); this.build();
    // the canvas keeps its picture: while nobody moves the map, four in five frames need no land at all
    const now = [cam.x, cam.y, cam.s, R.view.w, R.view.h, R.gen, this.key, st.weather.kind].join(); this.owe = (this.owe || 0) + dt; const same = now === this.was; if (!this.fresh && same && !this.light && this.owe < .08) return true; // lighter while it moves, one sharp picture as soon as it rests
    this.light = !same && !this.fresh && !!this.was; this.scale = this.light ? cam.held ? .62 : .8 : 1; this.was = now; this.fresh = false; dt = this.owe; this.owe = 0;
    const amb = R.light(st); R.season(st); const u = this.P.u, w = st.weather, K = LAND[q.land], kind = { prairie: 0, farm: 1, forest: 2, desert: 3, swamp: 4 }[q.land], v = R.view;
    const C = { clear: .06, cloud: .36, chinook: .28, overcast: .78, rain: .82, snow: .80, storm: .74, fog: .40 }[w.kind] ?? .2, D = { overcast: .75, rain: .9, snow: .7, storm: 1, fog: .5 }[w.kind] || 0, F = w.kind === 'fog' ? .85 : w.kind === 'rain' || w.kind === 'snow' ? .22 : 0; if (this.cover === null) { this.cover = C; this.dk = D; this.fg = F; } const e = Math.min(1, dt * .5); this.cover += (C - this.cover) * e; this.dk += (D - this.dk) * e; this.fg += (F - this.fg) * e;
    const a = ((w.windDir || 270) + 180) * Math.PI / 180, s = dt * st.speed * (.5 + (w.windKt || 5) * .05); this.wind[0] += Math.sin(a) * s; this.wind[1] -= Math.cos(a) * s;
    const F0 = this.scale < 1 ? R.soft('landlq', Math.ceil(v.w * this.scale), Math.ceil(v.h * this.scale)) : null, vw = F0 ? F0.w : v.w, vh = F0 ? F0.h : v.h; gl.bindFramebuffer(gl.FRAMEBUFFER, F0 ? F0.f : null); gl.viewport(0, 0, vw, vh); for (const f of [gl.DEPTH_TEST, gl.BLEND, gl.STENCIL_TEST]) gl.disable(f); gl.colorMask(true, true, true, true); gl.useProgram(this.P.p);
    this.use(10, this.tT, u.uT); this.use(11, this.tN, u.uN); this.use(12, this.tR, u.uR); this.use(13, this.tS, u.uS);
    const f1 = (n, x) => u[n] && gl.uniform1f(u[n], x), f2 = (n, x, y) => u[n] && gl.uniform2f(u[n], x, y), f3 = (n, c) => u[n] && gl.uniform3f(u[n], c[0], c[1], c[2]);
    f2('uView', vw, vh); f2('uC', cam.x, cam.y); f1('uZ', cam.s * v.dpr * vw / v.w); f1('uZf', cam.s * v.dpr); f1('uTime', R.time); f1('uNight', R.night); f1('uFarm', K[4]); f1('uWoods', q.wood); f1('uKind', kind); f1('uCoast', q.coast.length ? 1 : 0); f1('uWarm', Math.max(0, Math.min(1, q.clim.t / 16))); f1('uSnowK', Math.max(0, Math.min(1, R.sea[3] * q.clim.snow))); f1('uCover', this.cover); f1('uDark', this.dk); f1('uFogA', this.fg); f1('uFlash', w.kind === 'storm' && st.speed && Math.random() < .02 ? .3 : 0); f1('uGlow', 1); f2('uWind', this.wind[0], this.wind[1]); f2('uOff', (this.seed * 37.7) % 611, (this.seed * 91.3) % 737);
    const la = (amb[0] + amb[1] + amb[2]) / 3; f3('uAmb', amb.map(v => v + (la - v) * .30 * (1 - R.night))); f3('uGa', rgb(K[0])); f3('uGb', rgb(K[1])); f3('uWd', rgb(K[3])); f3('uFogC', [.78 * amb[0], .82 * amb[1], .86 * amb[2]]); gl.uniform3fv(u.uF, new Float32Array(K[2].flatMap(rgb))); gl.uniform4fv(u.uSea, R.sea);
    gl.bindVertexArray(R.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); if (F0) R.pass(this.C, F0, { f: null, w: v.w, h: v.h }, u => gl.uniform2f(u.uOut, 1 / v.w, 1 / v.h)); return true;
  }
}
