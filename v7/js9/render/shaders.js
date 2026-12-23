export const SPRITE_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos;      // art px x, art px y, base depth
layout(location=1) in vec2 aDep;      // sprite depth range
layout(location=2) in vec4 aRect;     // atlas x y w h
layout(location=3) in vec2 aOff;      // origin inside the sprite
layout(location=4) in vec4 aC1;
layout(location=5) in vec4 aC2;
layout(location=6) in vec4 aMisc;     // page, mode, tint, spare
uniform vec2 uCam, uView; uniform float uK;   // uK = framebuffer px per art px (<=1)
out vec2 vUV; flat out vec4 vRect; flat out vec3 vDep; flat out vec4 vC1, vC2; flat out ivec4 vMisc; out vec2 vWorld;
void main(){
  vec2 c = vec2(float(gl_VertexID&1), float(gl_VertexID>>1));
  vec2 p = floor(aPos.xy+0.5) - aOff + c*aRect.zw;
  vUV = c*aRect.zw; vRect = aRect; vDep = vec3(aPos.z, aDep); vC1 = aC1; vC2 = aC2; vMisc = ivec4(aMisc+0.5); vWorld = p;
  vec2 q = (p-uCam)*uK/uView*2.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0);
}`;

const COMMON = `
uniform highp sampler2D uTex0, uTex1, uTex2, uTex3, uTex4; uniform sampler2D uPal; uniform sampler2D uNoise;
uniform vec3 uAmb; uniform float uNight, uSnow, uWet, uTime; uniform vec2 uCloud; uniform float uCloudAmt; uniform vec4 uSea; uniform vec4 uRw[12];
uvec4 texel(int page, ivec2 p){ vec4 t; if(page==0) t=texelFetch(uTex0,p,0); else if(page==1) t=texelFetch(uTex1,p,0); else if(page==2) t=texelFetch(uTex2,p,0); else if(page==3) t=texelFetch(uTex3,p,0); else t=texelFetch(uTex4,p,0); return uvec4(t*255.0+0.5); }
float bayer(ivec2 p){ vec2 a=vec2(p&3); vec2 h=floor(a*0.5); return fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(a.x*0.5+a.y*a.y*0.75); }
`;
export const spriteFS = (minify, ground) => `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; flat in vec4 vRect; flat in vec3 vDep; flat in vec4 vC1, vC2; flat in ivec4 vMisc; in vec2 vWorld;
uniform float uK; ${COMMON}
out vec4 o; float gCloud=1.0;
bool gKill=false;
float green(vec3 c){ return smoothstep(0.02,0.11,c.g-c.b)*smoothstep(-0.05,0.03,c.g-c.r); }
vec3 shade(uvec4 t, vec2 w){
  int b=int(t.b); vec3 c;
  if(b>=64){ vec3 L = b>=160 ? vC2.rgb : vC1.rgb; float s=float((b-64)%96)/95.0; s=pow(s,2.2)*1.5; vec3 l=pow(L,vec3(2.2))*min(s,1.0)+max(s-1.0,0.0)*0.8; c=pow(min(l,vec3(1.0)),vec3(1.0/2.2)); }
  else c = texelFetch(uPal, ivec2(int(t.r),0),0).rgb;
  
  ${ground ? `
  float gr=0.0; if(vMisc.y!=2){ gr=green(c); float L=dot(c,vec3(0.3,0.6,0.1));
    vec3 s=c*vec3(0.95,1.05,0.92)*uSea.x+mix(c,L*vec3(1.16,1.08,0.60),0.30)*uSea.y+mix(c,L*vec3(1.28,1.08,0.60),0.62)*uSea.z+mix(c,L*vec3(1.20,1.05,0.76),0.80)*uSea.w; c=mix(c,s,gr); }
  if(vMisc.y>=8){ vec4 R=uRw[vMisc.y-8]; float ax=floor(R.x*0.5), am=R.x-ax*2.0; vec2 q=vec2(w.x/48.0+w.y/24.0, w.y/24.0-w.x/48.0)*0.5; float u=ax<0.5?q.x:ax<1.5?q.y:ax<2.5?(q.x+q.y)*0.70711:(q.x-q.y)*0.70711; float e=texture(uNoise,w*vec2(1.0,2.0)/60.0).b*0.5; if(u>R.y+e&&u<R.z-e) am=min(am,0.05);
    float n=texture(uNoise, w*vec2(1.0,2.0)/300.0).g, h=texture(uNoise, w*vec2(1.0,2.0)/90.0).b; float a=mix(am*1.25,uSnow*1.35,gr), k=smoothstep(0.0,0.35,a-(n*0.6+h*0.4)+0.12); c=mix(c,vec3(0.90,0.93,0.98)*(0.90+0.12*h),k*0.92); }
  else if(uSnow>0.01 && vMisc.y!=2){ float n=texture(uNoise, w*vec2(1.0,2.0)/420.0).g; float h=texture(uNoise, w*vec2(1.0,2.0)/96.0).b; float k=smoothstep(0.0,0.35,uSnow*(vMisc.y==1?0.55:1.35)-(n*0.6+h*0.4)+0.12); vec3 sn=vec3(0.90,0.93,0.98)*(0.90+0.12*h); c=mix(c,sn,k*0.92); }
  c*=1.0-0.16*uWet;` : `
  if(uSnow>0.01 && vMisc.y==4){ float h=texture(uNoise, w*vec2(1.0,2.0)/110.0).g; float lum=dot(c,vec3(0.3,0.6,0.1)); float k=smoothstep(0.25,0.75,uSnow-h*0.5+0.1)*smoothstep(0.30,0.52,lum); c=mix(c,vec3(0.90,0.93,0.98),k*0.62); }
  if(vMisc.y==3){ float L=dot(c,vec3(0.3,0.6,0.1)), d=green(c)*smoothstep(0.17,0.27,L); if(d>0.05){ float r=fract(sin(vDep.x*71.7+vRect.x*0.37)*43758.5), le=0.8+0.4*texture(uNoise,w/38.0).b;
    vec3 au=mix(vec3(1.72,1.16,0.30),vec3(1.80,0.80,0.30),step(0.72,r)*0.9)*L*le; au=mix(c,au,smoothstep(0.0,0.25,uSea.z*1.25-r*0.35)); vec3 s=c*vec3(0.98,1.06,0.90)*uSea.x+c*uSea.y+au*uSea.z+L*vec3(1.05,0.90,0.76)*uSea.w; c=mix(c,s,d);
    if(d>0.4 && bayer(ivec2(floor(w)))<uSea.w*0.52) gKill=true; } }
  if(uSnow>0.01 && vMisc.y==3){ float h=texture(uNoise, w*vec2(1.0,2.0)/70.0).b; float k=smoothstep(0.3,0.7,uSnow*0.9-h*0.6+0.25); c=mix(c,vec3(0.93,0.95,0.99),k*0.55); }`}
  vec3 r = c*uAmb*gCloud;
  if(b>0&&b<32){ float e=float(b)/31.0*uNight; r += e*vec3(1.0,0.80,0.46)*(0.50+0.45*c); }
  else if(b>=32&&b<64){ float e=float(b-31)/32.0; r = max(r, mix(r, c*1.15+0.05, e*clamp(uNight*1.3,0.0,1.0))); }
  return r;
}
void main(){
  ivec2 base=ivec2(vRect.xy), mx=ivec2(vRect.zw)-1; int page=vMisc.x; vec3 col; float dep; if(uCloudAmt>0.01) gCloud=1.0-0.20*uCloudAmt*smoothstep(0.52,0.62,texture(uNoise,(vWorld*vec2(1.0,2.0)+uCloud)/2600.0).r);
  ${minify ? `
  float q=0.25/uK; vec3 acc=vec3(0.0); float n=0.0, dd=0.0;
  for(int i=0;i<4;i++){ vec2 uv=vUV+vec2((i&1)==0?-q:q,(i&2)==0?-q:q); ivec2 p=clamp(ivec2(floor(uv)),ivec2(0),mx); uvec4 t=texel(page,base+p); if(t.r==0u) continue; gKill=false; vec3 sc=shade(t,vWorld); if(gKill) continue; acc+=sc; dd=max(dd,float(t.g)); n+=1.0; }
  if(n<1.5) discard; col=acc/n; dep=dd/255.0;` : `
  uvec4 t=texel(page, base+clamp(ivec2(floor(vUV)),ivec2(0),mx)); if(t.r==0u) discard; col=shade(t,vWorld); if(gKill) discard; dep=float(t.g)/255.0;`}
  ${ground ? `
  if(vMisc.z==1) col=mix(col, vec3(dot(col,vec3(0.3,0.6,0.1)))*vec3(0.86,0.90,0.94), 0.24);` : `
  if(vMisc.z==1||vMisc.z==2){ ivec2 g=ivec2(gl_FragCoord.xy); if(((g.x+g.y)&1)==0) discard; col=mix(col, vMisc.z==1?vec3(0.45,0.95,0.50):vec3(1.0,0.30,0.22), 0.45); }
  else if(vMisc.z==3) col=mix(col, vec3(1.0,0.95,0.6), 0.22+0.12*sin(uTime*5.0));
  gl_FragDepth = 1.0-clamp((vDep.x+mix(vDep.y,vDep.z,dep)+12.0)/160.0,0.0,1.0);`}
  o=vec4(col,1.0);
}`;

export const SHADOWSPR_FS = (minify) => `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; flat in vec4 vRect; flat in vec3 vDep; flat in vec4 vC1, vC2; flat in ivec4 vMisc; in vec2 vWorld;
uniform highp sampler2D uTex0,uTex1,uTex2,uTex3,uTex4; uniform float uDark; out vec4 o;
uvec4 texel(int page, ivec2 p){ vec4 t; if(page==0) t=texelFetch(uTex0,p,0); else if(page==1) t=texelFetch(uTex1,p,0); else if(page==2) t=texelFetch(uTex2,p,0); else if(page==3) t=texelFetch(uTex3,p,0); else t=texelFetch(uTex4,p,0); return uvec4(t*255.0+0.5); }
void main(){ uvec4 t=texel(vMisc.x, ivec2(vRect.xy)+clamp(ivec2(floor(vUV)),ivec2(0),ivec2(vRect.zw)-1)); if(t.r==0u) discard; o=vec4(0.0,0.0,0.0,uDark); }`;

// aircraft shadows: proxy mesh squashed onto the ground along the sun direction
export const SHMESH_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; uniform vec4 uAt; uniform vec2 uHd, uPt; uniform vec2 uSun; uniform vec2 uCam,uView; uniform float uK;
void main(){ vec3 p=vec3(aP.x*uPt.x-aP.z*uPt.y, aP.y, aP.x*uPt.y+aP.z*uPt.x); vec2 q=vec2(p.x*uHd.x-p.y*uHd.y, p.x*uHd.y+p.y*uHd.x); float z=max(p.z,0.0)+uAt.z; vec2 g=uAt.xy+q-uSun*z;
  vec2 a=vec2((g.x-g.y)*48.0,(g.x+g.y)*24.0); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,0.0,1.0); }`;
export const SHMESH_FS = `#version 300 es
precision mediump float; uniform float uDark; out vec4 o; void main(){ o=vec4(0.0,0.0,0.0,uDark); }`;

// flat world polygons and grid lines
export const POLY_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform vec2 uCam,uView; uniform float uK; out vec4 vC; out vec2 vP;
void main(){ vec2 a=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0-aP.z*58.79); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,0.0,1.0); vC=aC; vP=a; }`;
export const POLY_FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o; void main(){ o=vec4(vC.rgb*vC.a,vC.a); }`;

// round glows, pixel particles, light pools
export const GLOW_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec4 aS; layout(location=2) in vec4 aC;  // aS: rx, ry (art px), depth bias, kind (0 glow,1 solid px,2 pool,3 soft puff)
uniform vec2 uCam,uView; uniform float uK; out vec2 vU; flat out vec4 vC; flat out float vKind; flat out vec2 vR;
void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.0-1.0; vec2 a=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0-aP.z*58.79); a=floor(a)+0.5; vec2 r=max(aS.xy, vec2(0.75/uK)); a+=c*r; vU=c; vR=r; vKind=aS.w;
  float d=(aP.x+aP.y)*0.61237+aP.z*0.5+aS.z; float z=1.0-clamp((d+12.0)/160.0,0.0,1.0); vec2 n=(a-uCam)*uK/uView*2.0; gl_Position=vec4(n.x,-n.y,z*2.0-1.0,1.0); vC=aC; }`;
export const GLOW_FS = `#version 300 es
precision highp float; in vec2 vU; flat in vec4 vC; flat in float vKind; flat in vec2 vR; out vec4 o;
float bayer(ivec2 p){ vec2 a=vec2(p&3); vec2 h=floor(a*0.5); return fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(a.x*0.5+a.y*a.y*0.75); }
void main(){ float r=length(vU); if(vKind>0.5&&vKind<1.5){ o=vec4(vC.rgb*vC.a,vC.a); return; } if(vKind>2.5){ vec2 q=(floor(vU*vR)+0.5)/vR; float a=1.0-smoothstep(0.3,1.0,length(q)); a=floor(a*5.0+0.5)/5.0*vC.a; if(a<=0.0) discard; o=vec4(vC.rgb*a,a); return; } if(r>1.0) discard; float g=1.0-r; float a= vKind>1.5 ? g*g*0.8 : g*g*0.55 + smoothstep(1.35/max(vR.x,1.4),0.0,r)*1.2; a=floor(a*12.0+bayer(ivec2(gl_FragCoord.xy)))/12.0; o=vec4(vC.rgb*vC.a*a,0.0); }`;

export const FULL_VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
export const SKY_FS = `#version 300 es
precision highp float; uniform vec2 uView,uCam; uniform float uK; uniform vec3 uTop,uBot; uniform float uNight; out vec4 o;
float bayer(ivec2 p){ vec2 a=vec2(p&3); vec2 h=floor(a*0.5); return fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(a.x*0.5+a.y*a.y*0.75); }
void main(){ float t=gl_FragCoord.y/uView.y; float b=bayer(ivec2(gl_FragCoord.xy)); float q=floor(t*14.0+b)/14.0; vec3 c=mix(uBot,uTop,q);
  o=vec4(c,1.0); }`;
export const BLIT_FS = `#version 300 es
precision highp float; uniform sampler2D uScene; uniform vec2 uSize,uDev,uFrac; uniform float uS; uniform float uFlash,uFog,uTime,uPx; uniform vec3 uFogC; uniform vec2 uOrg; uniform vec4 uBolt; uniform sampler2D uNoise; out vec4 o;
float bayer(ivec2 p){ vec2 a=vec2(p&3); vec2 h=floor(a*0.5); return fract(h.x*0.5+h.y*h.y*0.75)*0.25+fract(a.x*0.5+a.y*a.y*0.75); }
void main(){ vec2 d=vec2(gl_FragCoord.x, gl_FragCoord.y); vec2 p=(d-uDev*0.5)/uS+uFrac+uSize*0.5; vec2 f=floor(p-0.5), r=p-0.5-f; float w=max(uS,1.0); r=clamp((r-0.5)*w+0.5,0.0,1.0); vec3 c=texture(uScene,(f+0.5+r)/uSize).rgb;
  if(uFog>0.004){ vec2 w=(uOrg+(d-uDev*0.5)*vec2(1.0,-1.0)*uPx)*vec2(1.0,1.9); float n=texture(uNoise,w/2300.0+uTime*vec2(0.0040,0.0011)).r*0.62+texture(uNoise,w/900.0-uTime*vec2(0.0062,-0.0023)).g*0.38; float f=uFog*(0.46+0.95*smoothstep(0.28,0.74,n)); c=mix(c,uFogC*(0.92+0.16*n),clamp(f,0.0,0.88)); }
  if(uBolt.w>0.01 && d.y>uBolt.y){ float y=d.y/uDev.y; float x=uBolt.x+(texture(uNoise,vec2(y*0.55,uBolt.z)).r-0.5)*uDev.y*0.42+(texture(uNoise,vec2(y*2.1,uBolt.z+0.37)).b-0.5)*uDev.y*0.09; float q=abs(d.x-x); c+=uBolt.w*(vec3(0.95,0.97,1.0)*smoothstep(3.0,0.6,q)+vec3(0.45,0.50,0.85)*exp(-q/34.0)*0.45); }
  float b=bayer(ivec2(floor(p)))-0.47; c=floor(clamp(c,0.0,1.0)*40.0+0.5+b*0.9)/40.0; o=vec4(c+uFlash,1.0); }`;
