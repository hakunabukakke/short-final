export const SPRITE_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos;      // art px x, art px y, base depth
layout(location=1) in vec2 aDep;      // sprite depth range
layout(location=2) in vec4 aRect;     // atlas x y w h
layout(location=3) in vec2 aOff;      // origin inside the sprite
layout(location=4) in vec4 aC1;
layout(location=5) in vec4 aC2;
layout(location=6) in vec4 aMisc;     // page, mode, tint, palette
uniform vec2 uCam, uView; uniform float uK;   // uK = framebuffer px per art px (<=1)
out vec2 vUV; flat out vec4 vRect; flat out vec3 vDep; flat out vec4 vC1, vC2; flat out ivec4 vMisc; out vec2 vWorld;
void main(){
  vec2 c = vec2(float(gl_VertexID&1), float(gl_VertexID>>1));
  // Between two of its pictures a thing is turned a little: the ground plane rotates by da as seen from here, about a point aC2.a px above the ground.
  vec2 d = c*aRect.zw - aOff; float da = (aC1.a*255.0-128.0)/127.0*0.2; if(abs(da)>0.0005){ float h=aC2.a*255.0, u=d.x, v=d.y+h, S=sin(da), C=cos(da); d = vec2(u*C-2.0*v*S, v*C+0.5*u*S-h); }
  vec2 p = floor(aPos.xy+0.5) + d;
  vUV = c*aRect.zw; vRect = aRect; vDep = vec3(aPos.z, aDep); vC1 = aC1; vC2 = aC2; vMisc = ivec4(aMisc+0.5); vWorld = p;
  vec2 q = (p-uCam)*uK/uView*2.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0);
}`;

const TEXEL = `uvec4 texel(int page, ivec2 p){ vec4 t; if(page==0) t=texelFetch(uTex0,p,0); else if(page==1) t=texelFetch(uTex1,p,0); else if(page==2) t=texelFetch(uTex2,p,0); else if(page==3) t=texelFetch(uTex3,p,0); else if(page==4) t=texelFetch(uTex4,p,0); else if(page==5) t=texelFetch(uTex5,p,0); else if(page==6) t=texelFetch(uTex6,p,0); else if(page==7) t=texelFetch(uTex7,p,0); else if(page==8) t=texelFetch(uTex8,p,0); else t=texelFetch(uTex9,p,0); return uvec4(t*255.0+0.5); }
bool none(int page, uvec4 t){ return page==4 ? t.a==0u : t.r==0u; }`;
const COMMON = `
uniform highp sampler2D uTex0, uTex1, uTex2, uTex3, uTex4, uTex5, uTex6, uTex7, uTex8, uTex9; uniform sampler2D uPal; uniform sampler2D uNoise; uniform sampler2D uLm, uLd; uniform float uTwo; uniform vec2 uLo, uLs;
uniform vec3 uAmb, uShT; uniform float uNight, uSnow, uWet, uTime; uniform vec2 uCloud, uView; uniform float uCloudAmt; uniform vec4 uSea, uLand; uniform vec4 uRw[12]; uniform vec2 uPl[3]; uniform int uPi; uniform float uDirt; uniform highp sampler2D uTs;
${TEXEL}
float bayer(ivec2 p){ vec2 a=vec2(p&3); vec2 h=floor(a*0.5); return fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(a.x*0.5+a.y*a.y*0.75); }
`;
// uLm: light pools in rgb and shade in alpha, drawn beforehand at half size and blurred
export const spriteFS = (minify, ground) => `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; flat in vec4 vRect; flat in vec3 vDep; flat in vec4 vC1, vC2; flat in ivec4 vMisc; in vec2 vWorld;
uniform float uK; ${COMMON}
out vec4 o; float gCloud=1.0; vec4 gLm; vec3 gN; bool gKill=false;
float green(vec3 c){ return smoothstep(0.015,0.09,c.g-c.b)*smoothstep(-0.07,0.01,c.g-c.r); }
${ground ? `
// what there is instead of pavement before the war. uTs: g the kind of ground, b which way a track runs on, a where in its pad this tile lies. Back: colour, and how much of it is grass
vec4 dirt(vec2 w, vec2 iso, int md, float n1, float n2){
  vec2 q=vec2(w.x/48.0+w.y/24.0, w.y/24.0-w.x/48.0)*0.5, p=fract(q)-0.5; ivec4 T=ivec4(texelFetch(uTs,clamp(ivec2(floor(q)),ivec2(0),ivec2(95)),0)*255.0+0.5);
  float h=texture(uNoise,iso/74.0).b, f=texture(uNoise,iso/23.0).r, g=texture(uNoise,iso/9.0).b, tone=0.80+0.20*n2+0.16*h+0.12*f;
  vec3 grass=vec3(0.345,0.395,0.190)*(0.80+0.22*h+0.22*f+0.10*n2), earth=vec3(0.545,0.420,0.285)*tone; float G=0.0; vec3 c;
  if(md>=8){ c=vec3(0.690,0.565,0.395)*(0.84+0.14*n2+0.14*h+0.10*f); vec4 R=uRw[md-8]; float ax=floor(R.x*0.5), u=ax<0.5?q.x:ax<1.5?q.y:ax<2.5?(q.x+q.y)*0.70711:(q.x-q.y)*0.70711, l=(ax<0.5?q.y:ax<1.5?q.x:ax<2.5?(q.y-q.x)*0.70711:(q.x+q.y)*0.70711)-R.w, al=abs(l);   // the strip: pale, graded, worn in the middle, whitewashed stones along both sides
    c*=1.0-0.13*smoothstep(0.10,0.0,abs(al-0.13))*(0.6+0.6*f); c*=1.0-0.07*smoothstep(0.35,0.05,al); float ed=smoothstep(0.62,0.80,al+(h-0.5)*0.22); G=ed*0.9; c=mix(c,grass,G);
    vec2 m=vec2(mod(u-R.y-0.25,1.25)-0.625,al-0.66); float nd=min(abs(u-R.y-0.14),abs(u-R.z+0.14)); if(nd<0.3&&al<0.70) m=vec2(nd,mod(al+0.11,0.22)-0.11); float d=length(m), r=0.052; float sh=length(m+vec2(-0.03,0.0)); c=mix(c,c*0.55,smoothstep(r+0.03,r,sh)*0.8); float st=smoothstep(r,r-0.018,d); c=mix(c,vec3(0.93,0.91,0.85),st); G*=1.0-st; }
  else if(T.g==3){ c=vec3(0.560,0.545,0.510)*(0.74+0.20*n2+0.12*h+0.34*(g-0.5)+0.18*f); G=smoothstep(0.80,0.90,h*0.7+f*0.3)*0.35; c=mix(c,grass,G); }                   // packed ground: gravel
  else if(T.g==4){ vec2 P=p+0.5+vec2(T.a&3,(T.a>>2)&3), S=vec2(((T.a>>4)&3)+1,((T.a>>6)&3)+1); vec2 E=min(P,S-P); float e=min(E.x,E.y); c=vec3(0.345,0.325,0.305)*(0.78+0.18*n2+0.14*h+0.34*(g-0.5)+0.14*f);        // a tie-down: cinders, chalk at the corners, pegs and ropes
    float ro=smoothstep(0.05,0.11,e+(h-0.5)*0.05); G=(1.0-ro)*0.9; c=mix(grass,c,ro); float lw=0.030, a=0.16, le=0.26+0.10*(S.x-1.0); bool ch=(abs(E.x-a)<lw&&E.y>a-lw&&E.y<a+le)||(abs(E.y-a)<lw&&E.x>a-lw&&E.x<a+le); if(ch) c=mix(c,vec3(0.90,0.88,0.82),0.60+0.35*f);
    vec2 C=abs(P-S*0.5)/S; float rp=min(length(C-vec2(0.27,0.0)),length(C-vec2(0.0,0.27)))*min(S.x,S.y); if(rp<0.055) c=mix(c,vec3(0.80,0.68,0.46),0.9); if(rp<0.022) c=vec3(0.16,0.13,0.10); }
  else if(T.g==1||T.g==2){ float D=9.0; int n=0; vec2 a=vec2(0.0), b=vec2(0.0); for(int k=0;k<8;k++) if(((T.b>>k)&1)==1){ float an=float(k)*0.785398; vec2 d=vec2(cos(an),sin(an)); float l=(k&1)==1?0.72:0.52; D=min(D,length(p-d*clamp(dot(p,d),0.0,l))); if(n==0) a=d; else b=d; n++; }
    if(n==2&&abs(dot(a,b))<0.01){ vec2 o=(a+b)*0.5; D=abs(length(p-o)-0.5); if((int(T.b)&85)==0) D=9.0; } if(D>8.0) D=length(p);
    float rut=smoothstep(0.075,0.030,abs(D-0.155)+(f-0.5)*0.030);
    if(T.g==1){ float wn=smoothstep(0.43,0.27,D+(h-0.5)*0.12); G=1.0-max(rut,wn*(0.58+0.24*smoothstep(0.45,0.70,h))); c=mix(grass*mix(1.0,0.93,wn),earth*(1.10-0.34*rut),1.0-G); }       // a taxi track: two ruts through short grass
    else { c=vec3(0.640,0.560,0.445)*(0.78+0.16*n2+0.12*h+0.26*(g-0.5)+0.12*f); c*=1.0-0.24*rut; float ed=smoothstep(0.33,0.43,D+(h-0.5)*0.10); G=ed; c=mix(c,grass,G); } }                                        // the road: gravel from side to side
  else if(T.g==5){ c=vec3(0.500,0.455,0.375)*(0.80+0.16*n2+0.12*h+0.24*(g-0.5)+0.12*f); }
  else { G=0.62+0.25*smoothstep(0.35,0.65,h); c=mix(earth,grass,G); }
  return vec4(c,G);
}` : ''}
vec3 shade(uvec4 t, vec2 w){
  int b; vec3 c;
  if(vMisc.x==4){ b=int(t.a)-1; c=vec3(t.rgb)/255.0; }
  else { b=int(t.b);
    if(b>=64){ vec3 L = b>=160 ? vC2.rgb : vC1.rgb; float s=float((b-64)%96)/95.0; s=pow(s,2.2)*1.5; vec3 l=pow(L,vec3(2.2))*min(s,1.0)+max(s-1.0,0.0)*0.8; c=pow(min(l,vec3(1.0)),vec3(1.0/2.2)); }
    else c = texelFetch(uPal, ivec2(int(t.r),vMisc.w),0).rgb; }
  ${ground ? `
  int md=vMisc.y; bool flat_=md==2||md==5; vec2 iso=w*vec2(1.0,2.0);
  float gr=0.0; if(!flat_){ vec3 t0=c; gr=green(c); float L=dot(c,vec3(0.3,0.6,0.1)), n1=gN.x, n2=gN.y, n3=gN.z;
    float dry=smoothstep(0.36,0.76,n1*0.70+n2*0.30)*0.50+smoothstep(0.52,0.85,n2)*0.14;                       // no two fields of grass are alike
    if(md==6) dry*=0.25; vec3 gc=mix(mix(c,L*vec3(1.02,1.045,0.76),md==6?0.12:0.42),L*vec3(1.17,1.08,0.76),dry)*(0.90+0.14*n2+0.09*n3);
    c=mix(c*(0.90+0.13*n2+0.07*n3),gc,gr); L=dot(c,vec3(0.3,0.6,0.1));
    if(uDirt>0.5&&md!=6){ float pv=1.0-gr*(1.0-smoothstep(0.52,0.60,dot(t0,vec3(0.3,0.6,0.1)))); if(pv>0.01){ vec4 e=dirt(w,iso,md,n1,n2); c=mix(c,e.rgb,pv); gr=mix(gr,e.a,pv); L=dot(c,vec3(0.3,0.6,0.1)); b=0; } }   // 1928: no pavement anywhere, and every kind of ground its own
    vec3 s=c*vec3(0.94,1.03,0.88)*uSea.x+c*uSea.y+mix(c,L*vec3(1.26,1.08,0.62),0.55)*uSea.z+mix(c,L*vec3(1.18,1.05,0.78),0.80)*uSea.w; s=mix(s,vec3(dot(s,vec3(0.3,0.6,0.1))),md==6?0.0:uLand.w)*mix(uLand.rgb,vec3(1.0),md==6?0.6:0.0); c=mix(c,s,gr); }
  if(md>=8){ vec2 q=vec2(w.x/48.0+w.y/24.0, w.y/24.0-w.x/48.0)*0.5; float am=9.0;
    for(int i=0;i<12;i++){ vec4 R=uRw[i]; if(R.z<=R.y) continue; float ax=floor(R.x*0.5), u=ax<0.5?q.x:ax<1.5?q.y:ax<2.5?(q.x+q.y)*0.70711:(q.x-q.y)*0.70711, l=(ax<0.5?q.y:ax<1.5?q.x:ax<2.5?(q.y-q.x)*0.70711:(q.x+q.y)*0.70711)-R.w;
      if(i!=md-8&&(abs(l)>0.80||u<R.y||u>R.z)) continue; float s=R.x-ax*2.0;                                              // where two cross, whichever is cleaner
      if(i==uPi){ vec2 C=uPl[l<-0.26?0:l>0.26?2:1]; float e=(texture(uNoise,iso/60.0).b-0.5)*0.16; if(u>C.x+e&&u<C.y-e) s=min(s,0.05); } am=min(am,s); } // only where each of the blades has been
    if(am>8.0) am=0.0;
    float n=texture(uNoise, iso/300.0).g, h=texture(uNoise, iso/90.0).b; float a=mix(am*1.25,uSnow*1.35,gr), k=smoothstep(0.0,0.35,a-(n*0.6+h*0.4)+0.12); c=mix(c,vec3(0.82,0.87,0.95)*(0.90+0.14*h),k*mix(0.70,0.92,gr)); }
  else if(md==1){ vec2 q=vec2(w.x/48.0+w.y/24.0, w.y/24.0-w.x/48.0)*0.5; float h=texture(uNoise, iso/96.0).b, n=texture(uNoise, iso/420.0).g, s=texelFetch(uTs,clamp(ivec2(floor(q+(vec2(h,n)-0.5)*0.30)),ivec2(0),ivec2(95)),0).r, a=s>0.99?uSnow*0.92:s*1.275*1.05;
    if(a>0.01){ float k=smoothstep(0.0,s>0.99?0.20:0.30,a-(n*0.55+h*0.45)+0.12); c=mix(c,vec3(0.83,0.88,0.96)*(0.88+0.16*h),k*(s>0.99?0.80:0.80)); } }
  else if(uSnow>0.01 && !flat_){ float n=texture(uNoise, iso/420.0).g; float h=texture(uNoise, iso/96.0).b; float k=smoothstep(0.0,0.35,uSnow*(md==1?0.80:1.35)-(n*0.6+h*0.4)+0.12); vec3 sn=vec3(0.82,0.87,0.95)*(0.88+0.16*h); c=mix(c,sn,k*(md==1?0.62:0.92)); }
  c*=1.0-0.20*uWet;` : `
  if(uSnow>0.01 && vMisc.y==4 && (t.g&1u)==1u){ vec2 iso=w*vec2(1.0,2.0); float h=texture(uNoise,iso/120.0).g, f=texture(uNoise,iso/34.0).b, L=dot(c,vec3(0.3,0.6,0.1)); float k=smoothstep(0.0,0.22,uSnow*1.45-(h*0.62+f*0.30)); c=mix(c,vec3(0.86,0.90,0.97)*(0.76+0.09*f+0.15*smoothstep(0.08,0.55,L)),k*0.94); }  // the lowest bit of the depth: snow lies here
  if(vMisc.y==3){ float L=dot(c,vec3(0.3,0.6,0.1)), d=green(c)*smoothstep(0.13,0.22,L); if(d>0.05){ float r=fract(sin(vDep.x*71.7+vRect.x*0.37)*43758.5), le=0.8+0.4*texture(uNoise,w/38.0).b; c*=0.88+0.24*r;
    vec3 au=mix(vec3(1.66,1.12,0.34),vec3(1.72,0.78,0.32),step(0.72,r)*0.9)*L*le; au=mix(c,au,smoothstep(0.0,0.25,uSea.z*1.25-r*0.35)); vec3 s=c*vec3(0.98,1.06,0.90)*uSea.x+c*uSea.y+au*uSea.z+L*vec3(1.05,0.90,0.76)*uSea.w; c=mix(c,s,d);
    if(d>0.4 && bayer(ivec2(floor(w)))<uSea.w*0.52) gKill=true; } }
  if(uSnow>0.01 && vMisc.y==3){ float h=texture(uNoise, w*vec2(1.0,2.0)/70.0).b; float k=smoothstep(0.3,0.7,uSnow*0.9-h*0.6+0.25); c=mix(c,vec3(0.93,0.95,0.99),k*0.55); }`}
  vec3 cn=mix(c, dot(c,vec3(0.3,0.6,0.1))*vec3(0.94,0.98,1.30), 0.52*uNight);            // by moonlight colours fade to blue; lamps bring them back
  ${ground ? `vec3 r = cn*uAmb*gCloud*mix(vec3(1.0),uShT,gLm.a) + c*gLm.rgb/(1.0+0.35*gLm.r);
  if(b>=32&&b<64){ float e=float(b-31)/32.0; r += vMisc.x==4 ? c*e*uNight : c*e*uNight*vec3(1.35,0.90,0.48); }` : `vec3 r = cn*uAmb*gCloud + c*gLm.rgb*0.70;
  if(b>0&&b<32&&vMisc.z!=4){ float e=float(b)/31.0*uNight; r = r*(1.0-0.62*e) + e*vec3(1.0,0.79,0.47)*(0.50+0.46*c); }
  else if(b>=32&&b<64){ float e=float(b-31)/32.0; r = max(r, mix(r, c*1.15+0.05, e*clamp(uNight*1.3,0.0,1.0))); }`}
  return r;
}
void main(){
  ivec2 base=ivec2(vRect.xy), mx=ivec2(vRect.zw)-1; int page=vMisc.x; vec3 col; float dep; if(uCloudAmt>0.01) gCloud=1.0-0.24*uCloudAmt*smoothstep(0.46,0.66,texture(uNoise,(vWorld*vec2(1.0,2.0)+uCloud)/2600.0).r);
  gLm=texture(uLm,(gl_FragCoord.xy+uLo)*uLs); ${ground ? '' : 'if(uTwo>0.5) gLm.rgb=min(gLm.rgb+texture(uLd,gl_FragCoord.xy/uView).rgb,1.0);'}${ground ? ' { vec2 iso=vWorld*vec2(1.0,2.0); gN=vec3(texture(uNoise,iso/2100.0+0.31).r,texture(uNoise,iso/640.0).g,texture(uNoise,iso/150.0).b); }' : ''}
  ${minify ? `
  float q=0.25/uK; vec3 acc=vec3(0.0); float n=0.0, dd=0.0;
  for(int i=0;i<4;i++){ vec2 uv=vUV+vec2((i&1)==0?-q:q,(i&2)==0?-q:q); ivec2 p=clamp(ivec2(floor(uv)),ivec2(0),mx); uvec4 t=texel(page,base+p); if(none(page,t)) continue; gKill=false; vec3 sc=shade(t,vWorld); if(gKill) continue; acc+=sc; dd=max(dd,page==4?128.0:float(t.g)); n+=1.0; }
  if(n<1.5) discard; col=acc/n; dep=dd/255.0;` : `
  uvec4 t=texel(page, base+clamp(ivec2(floor(vUV)),ivec2(0),mx)); if(none(page,t)) discard; col=shade(t,vWorld); if(gKill) discard; dep=page==4?0.5:float(t.g)/255.0;`}
  ${ground ? `
  if(vMisc.z==1) col=mix(col, vec3(dot(col,vec3(0.3,0.6,0.1)))*vec3(0.88,0.90,0.90), 0.30);` : `
  if(vMisc.z==1||vMisc.z==2){ ivec2 g=ivec2(gl_FragCoord.xy); if(((g.x+g.y)&1)==0) discard; col=mix(col, vMisc.z==1?vec3(0.45,0.95,0.50):vec3(1.0,0.30,0.22), 0.45); }
  else if(vMisc.z==3) col=mix(col, vec3(1.0,0.95,0.6), 0.22+0.12*sin(uTime*5.0));
  gl_FragDepth = 1.0-clamp((vDep.x+mix(vDep.y,vDep.z,dep)+12.0)/160.0,0.0,1.0);`}
  o=vec4(col,${ground ? 'vMisc.y==5?0.5:1.0' : '1.0'});
}`;

export const SHADOWSPR_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; flat in vec4 vRect; flat in vec3 vDep; flat in vec4 vC1, vC2; flat in ivec4 vMisc; in vec2 vWorld;
uniform highp sampler2D uTex0,uTex1,uTex2,uTex3,uTex4,uTex5,uTex6,uTex7,uTex8,uTex9; out vec4 o;
${TEXEL}
void main(){ uvec4 t=texel(vMisc.x, ivec2(vRect.xy)+clamp(ivec2(floor(vUV)),ivec2(0),ivec2(vRect.zw)-1)); if(t.r==0u) discard; o=vec4(1.0); }`;

// aircraft shadows: proxy mesh squashed onto the ground along the sun direction
export const SHMESH_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; uniform vec4 uAt; uniform vec2 uHd, uPt; uniform vec2 uSun; uniform vec2 uCam,uView; uniform float uK;
void main(){ vec3 p=vec3(aP.x*uPt.x-aP.z*uPt.y, aP.y, aP.x*uPt.y+aP.z*uPt.x); vec2 q=vec2(p.x*uHd.x-p.y*uHd.y, p.x*uHd.y+p.y*uHd.x); float z=max(p.z,0.0)+uAt.z; vec2 g=uAt.xy+q-uSun*z;
  vec2 a=vec2((g.x-g.y)*48.0,(g.x+g.y)*24.0); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,0.0,1.0); }`;
export const SHMESH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.0); }`;
// the dim band where a wall meets the ground. aL: tiles from the middle along the walls, aH: half sizes
export const AO_VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; layout(location=1) in vec2 aL; layout(location=2) in vec2 aH; uniform vec2 uCam,uView; uniform float uK; out vec2 vL; flat out vec2 vH;
void main(){ vec2 a=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,0.0,1.0); vL=aL; vH=aH; }`;
export const AO_FS = `#version 300 es
precision highp float; in vec2 vL; flat in vec2 vH; out vec4 o; void main(){ float d=length(max(abs(vL)-vH,0.0)); float q=1.0-clamp(d/0.62,0.0,1.0); o=vec4(q*q*0.62); }`;
export const SOFT_FS = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform vec2 uPx, uO; out vec4 o;
void main(){ vec2 p=(gl_FragCoord.xy+uO)*uPx; vec4 c=texture(uSrc,p)*0.25; for(int i=0;i<4;i++){ vec2 d=vec2((i&1)==0?-1.0:1.0,(i&2)==0?-1.0:1.0); c+=texture(uSrc,p+d*uPx*1.15)*0.105+texture(uSrc,p+(i<2?vec2(d.x,0.0):vec2(0.0,i==2?-1.0:1.0))*uPx*2.0)*0.0825; } o=c; }`;
// The kept picture of everything that stands still, laid on the screen with its depth. The kept picture wraps round: uO is where the view starts in it.
// Over it go what drifts or moves: cloud shade, ripples, and the shade and headlights of traffic. Shade on shade does not add up.
export const OVER_FS = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uSrc, uDp; uniform sampler2D uLm, uLd, uNoise; uniform ivec2 uO, uT; uniform vec2 uView, uCam, uCloud; uniform vec3 uShT, uAmb, uRat, uTop, uBot; uniform float uK, uTime, uCloudAmt, uMv; out vec4 o;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy)+uO; q-=uT*ivec2(greaterThanEqual(q,uT)); vec4 t=texelFetch(uSrc,q,0); float dp=texelFetch(uDp,q,0).r; gl_FragDepth=dp;
  if(t.a<0.25){ o=vec4(mix(uBot,uTop,gl_FragCoord.y/uView.y),1.0); return; }
  vec3 c=t.rgb*uRat; vec2 iso=(uCam+(gl_FragCoord.xy-uView*0.5)*vec2(1.0,-1.0)/uK)*vec2(1.0,2.0);
  if(t.a<0.75){ float a=texture(uNoise,iso/310.0+uTime*vec2(0.0045,0.002)).g, r=texture(uNoise,iso/118.0-uTime*vec2(0.007,-0.004)).b, z=a*0.55+r*0.45; c*=0.84+0.34*z; c+=vec3(0.07,0.09,0.11)*smoothstep(0.62,0.80,z)*uAmb; }
  if(uCloudAmt>0.01) c*=1.0-0.24*uCloudAmt*smoothstep(0.46,0.66,texture(uNoise,(iso+uCloud)/2600.0).r);
  if(uMv>0.5){ vec4 d=texture(uLd,gl_FragCoord.xy/uView); if(d.a+d.r>0.002){ bool up=dp<1.0; if(!up){ float s=texture(uLm,vec2(q)/vec2(uT)).a; c*=mix(vec3(1.0),uShT,max(s,d.a))/mix(vec3(1.0),uShT,s); } float g=dot(c,vec3(0.3,0.6,0.1)); c+=mix(c,vec3(g)*vec3(1.12,1.0,0.80),0.6)*d.rgb*(up?1.45:2.05/(1.0+0.35*d.r)); } }
  o=vec4(c,1.0); }`;
// small patches of the picture, in its own pixels
export const PATCH_VS = `#version 300 es
precision highp float; uniform vec4 uR[96]; uniform vec2 uPx;
void main(){ vec4 r=uR[gl_InstanceID]; vec2 p=mix(r.xy,r.zw,vec2(float(gl_VertexID&1),float(gl_VertexID>>1))); gl_Position=vec4(p*uPx*2.0-1.0,0.0,1.0); }`;
// what is bright enough to bloom, a quarter the size, then smeared both ways
export const BRIGHT_FS = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uT; out vec4 o;
void main(){ vec2 p=gl_FragCoord.xy*uPx*4.0; vec3 c=(texture(uSrc,p+uPx*vec2(-1.0,-1.0)).rgb+texture(uSrc,p+uPx*vec2(1.0,-1.0)).rgb+texture(uSrc,p+uPx*vec2(-1.0,1.0)).rgb+texture(uSrc,p+uPx*vec2(1.0,1.0)).rgb)*0.25; float l=max(c.r,max(c.g,c.b)); o=vec4(c*smoothstep(uT,uT+0.35,l),1.0); }`;
export const BLUR_FS = `#version 300 es
precision highp float; uniform sampler2D uSrc; uniform vec2 uPx, uDir; out vec4 o;
void main(){ vec2 p=gl_FragCoord.xy*uPx, d=uDir*uPx; o=texture(uSrc,p)*0.227+(texture(uSrc,p+d*1.385)+texture(uSrc,p-d*1.385))*0.316+(texture(uSrc,p+d*3.231)+texture(uSrc,p-d*3.231))*0.0703; }`;

// flat world polygons and grid lines
export const POLY_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform vec2 uCam,uView; uniform float uK; out vec4 vC; out vec2 vP;
void main(){ vec2 a=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0-aP.z*58.79); vec2 n=(a-uCam)*uK/uView*2.0; float d=(aP.x+aP.y)*0.61237+aP.z*0.5+0.03, z=1.0-clamp((d+12.0)/160.0,0.0,1.0); gl_Position=vec4(n.x,-n.y,z*2.0-1.0,1.0); vC=aC; vP=a; }`; // the depth is for what is up in the air, like a rotor: what lies on the ground is drawn with the farthest there is
export const POLY_FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o; void main(){ o=vec4(vC.rgb*vC.a,vC.a); }`;

// round glows, particles, light pools
export const GLOW_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec4 aS; layout(location=2) in vec4 aC;  // aS: rx, ry (art px), depth bias, kind (0 glow,1 solid px,2 pool,3 soft puff,4 glow that lies flat on the ground)
uniform vec2 uCam,uView; uniform float uK; out vec2 vU; flat out vec4 vC; flat out float vKind; flat out vec2 vR;
void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.0-1.0; vec2 a=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0-aP.z*58.79); a=floor(a)+0.5; vec2 r=max(aS.xy, vec2(0.75/uK)); a+=c*r; vU=c; vR=r; vKind=aS.w;
  float d=(aP.x+aP.y)*0.61237+aP.z*0.5+aS.z; if(aS.w>3.5) d+=c.y*r.y*0.025515; float z=1.0-clamp((d+12.0)/160.0,0.0,1.0); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,z*2.0-1.0,1.0); vC=aC; }`;
export const GLOW_FS = `#version 300 es
precision highp float; in vec2 vU; flat in vec4 vC; flat in float vKind; flat in vec2 vR; out vec4 o;
void main(){ float r=length(vU); if(vKind>0.5&&vKind<1.5){ o=vec4(vC.rgb*vC.a,vC.a); return; } if(r>1.0) discard;
  if(vKind>2.5&&vKind<3.5){ float a=(1.0-smoothstep(0.1,1.0,r))*vC.a; o=vec4(vC.rgb*a,a); return; }
  float g=1.0-r; float a= vKind>1.5&&vKind<3.5 ? g*g*(3.0-2.0*g) : g*g*0.42 + smoothstep(1.5/max(vR.x,1.5),0.0,r)*1.15; o=vec4(vC.rgb*vC.a*a,0.0); }`;

export const FULL_VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
export const SKY_FS = `#version 300 es
precision highp float; uniform vec2 uView,uCam; uniform float uK; uniform vec3 uTop,uBot; uniform float uNight; out vec4 o;
void main(){ float t=gl_FragCoord.y/uView.y; o=vec4(mix(uBot,uTop,t),1.0); }`;
// To the screen. Enlarging follows the direction of edges (after AMD's FidelityFX EASU, MIT), so slanting lines stay lines instead of stairs.
export const BLIT_FS = `#version 300 es
precision highp float; precision highp int; uniform highp sampler2D uScene; uniform sampler2D uBloom; uniform vec2 uSize,uDev,uFrac; uniform float uS, uFine, uBl, uNight, uWarm; uniform float uFlash,uFog,uTime,uPx; uniform vec3 uFogC; uniform vec2 uOrg; uniform vec4 uBolt; uniform sampler2D uNoise; out vec4 o;
vec3 T(ivec2 p){ return texelFetch(uScene,clamp(p,ivec2(0),ivec2(uSize)-1),0).rgb; }
float lu(vec3 c){ return c.g+0.5*(c.r+c.b); }
void part(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e){
  float x=d-b, m=max(abs(d-c),abs(c-b)); dir.x+=x*w; x=clamp(abs(x)/max(m,1e-5),0.0,1.0); len+=x*x*w; float y=e-a; m=max(abs(e-c),abs(c-a)); dir.y+=y*w; y=clamp(abs(y)/max(m,1e-5),0.0,1.0); len+=y*y*w; }
void tap(inout vec4 A, vec2 q, vec2 dir, vec2 l2, float lob, float clp, vec3 c){ vec2 v=vec2(q.x*dir.x+q.y*dir.y, q.y*dir.x-q.x*dir.y)*l2; float d=min(dot(v,v),clp), wb=0.4*d-1.0, wa=lob*d-1.0; wb*=wb; wa*=wa; wb=1.5625*wb-0.5625; A+=vec4(c,1.0)*(wb*wa); }
vec3 enlarge(vec2 p){ p-=0.5; vec2 f0=floor(p); p-=f0; ivec2 I=ivec2(f0);
  vec3 f=T(I),g=T(I+ivec2(1,0)),j=T(I+ivec2(0,1)),k=T(I+ivec2(1,1)),sp=max(max(f,g),max(j,k))-min(min(f,g),min(j,k)); if(max(sp.r,max(sp.g,sp.b))<0.045){ vec2 q=p*p*(3.0-2.0*p); return mix(mix(f,g,q.x),mix(j,k,q.x),q.y); }
  vec3 b=T(I+ivec2(0,-1)),c=T(I+ivec2(1,-1)),e=T(I+ivec2(-1,0)),h=T(I+ivec2(2,0)),i=T(I+ivec2(-1,1)),l=T(I+ivec2(2,1)),n=T(I+ivec2(0,2)),q=T(I+ivec2(1,2));
  float bl=lu(b),cl=lu(c),el=lu(e),fl=lu(f),gl=lu(g),hl=lu(h),il=lu(i),jl=lu(j),kl=lu(k),ll=lu(l),nl=lu(n),ql=lu(q); vec2 dir=vec2(0.0); float len=0.0;
  part(dir,len,(1.0-p.x)*(1.0-p.y),bl,el,fl,gl,jl); part(dir,len,p.x*(1.0-p.y),cl,fl,gl,hl,kl); part(dir,len,(1.0-p.x)*p.y,fl,il,jl,kl,nl); part(dir,len,p.x*p.y,gl,jl,kl,ll,ql);
  float r=dot(dir,dir); dir=r<3e-5?vec2(1.0,0.0):dir*inversesqrt(r); len*=0.5; len*=len; float st=1.0/max(abs(dir.x),abs(dir.y)); vec2 l2=vec2(1.0+(st-1.0)*len,1.0-0.5*len); float lob=0.5-0.29*len, clp=1.0/lob; vec4 A=vec4(0.0);
  tap(A,vec2(0,-1)-p,dir,l2,lob,clp,b); tap(A,vec2(1,-1)-p,dir,l2,lob,clp,c); tap(A,vec2(-1,1)-p,dir,l2,lob,clp,i); tap(A,vec2(0,1)-p,dir,l2,lob,clp,j); tap(A,-p,dir,l2,lob,clp,f); tap(A,vec2(-1,0)-p,dir,l2,lob,clp,e); tap(A,vec2(1,1)-p,dir,l2,lob,clp,k); tap(A,vec2(2,1)-p,dir,l2,lob,clp,l); tap(A,vec2(2,0)-p,dir,l2,lob,clp,h); tap(A,vec2(1,0)-p,dir,l2,lob,clp,g); tap(A,vec2(1,2)-p,dir,l2,lob,clp,q); tap(A,vec2(0,2)-p,dir,l2,lob,clp,n);
  return clamp(A.rgb/A.w,min(min(f,g),min(j,k)),max(max(f,g),max(j,k))); }
void main(){ vec2 d=vec2(gl_FragCoord.x, gl_FragCoord.y); vec2 p=(d-uDev*0.5)/uS+uFrac+uSize*0.5; vec3 c=uFine>0.5?enlarge(p):texture(uScene,p/uSize).rgb; vec2 art=uOrg+(d-uDev*0.5)*vec2(1.0,-1.0)*uPx;
  if(uS>1.6){ float g=texture(uNoise,art*vec2(1.0,2.0)/23.0).b+texture(uNoise,art*vec2(1.0,2.0)/9.0+0.37).b-1.0; c*=1.0+g*0.085*smoothstep(1.6,4.5,uS); }        // close up, a little grain where the picture has no more detail to give
  if(uBl>0.001) c+=texture(uBloom,p/uSize).rgb*uBl;
  float L=dot(c,vec3(0.3,0.6,0.1)); c=mix(vec3(L),c,0.94); c=mix(c,c*c*(3.0-2.0*c),0.16*(1.0-uNight)); c*=mix(vec3(1.0),mix(vec3(0.975,0.99,1.035),vec3(1.025,1.005,0.965),smoothstep(0.15,0.75,L)*(1.0-0.5*uNight)+0.5*uNight),uWarm);
  if(uFog>0.004){ vec2 w=art*vec2(1.0,1.9); float n=texture(uNoise,w/2300.0+uTime*vec2(0.0040,0.0011)).r*0.62+texture(uNoise,w/900.0-uTime*vec2(0.0062,-0.0023)).g*0.38; float f=uFog*(0.46+0.95*smoothstep(0.28,0.74,n)); c=mix(c,uFogC*(0.92+0.16*n),clamp(f,0.0,0.92)); }
  if(uBolt.w>0.01 && d.y>uBolt.y){ float y=d.y/uDev.y; float x=uBolt.x+(texture(uNoise,vec2(y*0.55,uBolt.z)).r-0.5)*uDev.y*0.42+(texture(uNoise,vec2(y*2.1,uBolt.z+0.37)).b-0.5)*uDev.y*0.09; float q=abs(d.x-x); c+=uBolt.w*(vec3(0.95,0.97,1.0)*smoothstep(3.0,0.6,q)+vec3(0.45,0.50,0.85)*exp(-q/34.0)*0.45); }
  float z=fract(52.9829189*fract(dot(d,vec2(0.06711056,0.00583715))))-0.5; o=vec4(clamp(c+uFlash,0.0,1.0)+z/255.0,1.0); }`;
