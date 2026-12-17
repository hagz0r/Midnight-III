'use strict';

const lightSource = `
uniform sampler2D film;
const vec3 luminance = vec3(.299,.587,.114);
vec3 source(vec2 q,float lod) {
  vec3 light=textureLod(film,q,lod).rgb;
  float l=dot(light,luminance);
  return light*smoothstep(.43,.88,l);
}

`;

// The half-size target stores only light scattered by the lens.
const raysShader = `
in vec2 uv;
out vec4 pixel;
uniform int samples;
uniform float turn;
${lightSource}
// Two optical axes. Sample bright emitters, never smear the base image.
void main() {
  vec2 q=uv*.5+.5;
  vec2 size=vec2(textureSize(film,0));
  vec2 px=vec2(size.y/size.x,1.)/1080.;
  vec2 axis=vec2(.839,.545)*px;
  vec2 second=vec2(-.545,.839)*px;
  vec3 rays=vec3(0.);
  for(int i=1;i<=8;i++){
    if(i>samples) break;
    float t=float(i)/float(samples);
    float d=3.+96.*t*t;
    float mip=1.+2.28*t;
    vec3 longRay=source(q+axis*d,mip)+source(q-axis*d,mip);
    vec3 crossRay=source(q+second*d*.58,mip)+source(q-second*d*.58,mip);
    rays+=(longRay+.43*crossRay)*(1.-.67*t);
    if(abs(turn)>.15) {
      rays+=source(q-vec2(px.x*turn*110.*t,0.),mip)*abs(turn)*(1.-t);
    }
  }
  pixel=vec4(rays*(.96/float(samples)),1.);
}
`;

// The film contains the world only. Its alpha carries the distance-weighted
// asphalt mask so heat shimmer cannot displace cars, buildings or the sky.
const filmShader = `
in vec2 uv;
out vec4 pixel;
uniform sampler2D surface, streakLight;
uniform bool hasSurface, allowBlur;
uniform vec4 cityA; // Hollywood, Bruges, Hong Kong, Vegas
uniform vec4 cityB; // Russia, Kurosawa, Japan, Tashkent
uniform vec4 glass; // bloom, halation, astigmatism, heat
uniform vec3 motion; // tunnel, streaks, vanishing point
uniform vec3 shock; // impact, eyelids, gold accent
uniform vec4 finish; // clock, grain, grade, flow
uniform vec2 air; // gust, moving dust
${lightSource}
float random(vec2 p){
  vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=smoothstep(vec2(0.),vec2(1.),fract(p));
  return mix(mix(random(i),random(i+vec2(1,0)),f.x),
             mix(random(i+vec2(0,1)),random(i+1.),f.x),f.y);
}
float airflow(vec2 point,float amount,float time) {
  float angle=atan(point.y,point.x);
  float sector=angle*54.;
  float lane=floor(sector);
  float phase=random(vec2(lane,17.));
  float cycle=time*(.73+phase*1.52)+phase*21.;
  float progress=fract(cycle);
  float seed=random(vec2(lane,floor(cycle)));
  float center=.14+.72*random(vec2(lane+23.,floor(cycle)));
  float lengthAlong=.16+.55*phase;
  float radial=length(point);
  float head=.49+progress*1.86;
  float segment=smoothstep(head-lengthAlong,head,radial)*(1.-smoothstep(head,head+.045,radial));
  float width=.041+.095*seed;
  float line=1.-smoothstep(.0,width,abs(fract(sector)-center));
  float visible=smoothstep(seed-.08,seed+.08,amount*.84);
  return line*segment*visible*(.25+.55*phase)*sin(progress*3.14159)*smoothstep(.53,1.15,radial);
}
vec3 lensTint(vec3 c,vec4 drop) {
  vec2 n=drop.rg*2.-1.;
  float kind=floor(drop.b*8.+.5);
  float d=length(n);
  vec3 tint;
  if(kind==1.) {
    float glint=exp(-dot(n-vec2(-.32,.49),n-vec2(-.32,.49))*35.);
    tint=c*(1.-.34*smoothstep(.48,.86,d)) + vec3(.94,.98,1.)*glint;
    tint+=vec3(.23,.25,.24)*smoothstep(.71,.91,d)*max(0.,-n.y);
  } else if(kind==3.) tint=vec3(.81,.9,1.);
  else if(kind==4.) tint=c*.56+vec3(.31,.36,.4);
  else if(kind==6.) tint=mix(c*vec3(.65,.055,.023)+vec3(.49,.003,.008),vec3(.012),cityB.y);
  else tint=mix(c,vec3(.23,.14,.06),kind==2.?.67:.25)+.029*n.y;
  return mix(c,tint,drop.a);
}
void main() {
  vec2 size=vec2(textureSize(film,0));
  vec2 px=vec2(size.y/size.x,1.)/1080.;
  float time=finish.x;
  vec2 q=uv*.5+.5;
  float radius=length(uv);
  float edge=smoothstep(.64-.19*motion.x,1.14,radius);
  float tunnel=motion.x*edge;
  vec4 drop=hasSurface?textureLod(surface,q,0.):vec4(0.);
  float material=floor(drop.b*8.+.5);
  if(material==1.) q-=(drop.rg-.5)*px*(34.+19.*drop.a)*drop.a;
  if(glass.w>.001) {
    float road=1.-textureLod(film,q,0.).a;
    vec2 column=vec2(q.x*51.,q.y*83.-time*1.47);
    vec2 ripple=vec2(noise(column),noise(column*.73+12.))-.5;
    q+=px*ripple*3.65*road*glass.w;
  }
  q-=uv*edge*shock.x*.009;
  vec3 c=textureLod(film,q,0.).rgb;
  if(edge>.0 && (motion.x+shock.x)>.001) {
    float blur=edge*min(1.,motion.x+.57*shock.x);
    if(allowBlur){
      vec2 offset=normalize(uv)*px*6.4*blur;
      vec3 soft=textureLod(film,q+offset,1.1).rgb+textureLod(film,q-offset,1.1).rgb;
      soft+=textureLod(film,q+.44*offset,1.).rgb+textureLod(film,q-.44*offset,1.).rgb;
      c=mix(c,soft*.25,blur*.84);
    }
    vec2 chroma=uv*px*edge*(smoothstep(.52,1.,motion.x)*1.48+shock.x*3.7);
    c.r=mix(c.r,textureLod(film,q+chroma,0.).r,.68);
    c.b=mix(c.b,textureLod(film,q-chroma,0.).b,.68);
  }

  vec3 nearLight=textureLod(film,q,2.1).rgb;
  vec3 halo=textureLod(film,q,4.35).rgb;
  vec3 wide=textureLod(film,q,6.1).rgb;
  float hollywood=cityA.x, bruges=cityA.y, hk=cityA.z, vegas=cityA.w;
  float ice=cityB.x, mono=cityB.y, cel=cityB.z, summer=cityB.w;
  vec3 warm=vec3(1.35,.93,.58);
  vec3 glow=max(nearLight-.35,0.)*.29+max(halo-.245,0.)*.24+max(wide-.23,0.)*.12;
  c+=glow*glass.x*(warm*hollywood+vec3(.82,1.,1.02)*hk+vec3(.28)*bruges+vec3(.35)*ice+vec3(.09)*mono+warm*.55*summer);
  c.r+=glass.y*(max(0.,nearLight.r-nearLight.g*.75-.21)*.27+max(0.,halo.r-.31)*.17);
  if(glass.z>.001) {
    float falloff=1.-.86*smoothstep(.22,.74,dot(c,luminance));
    c+=texture(streakLight,q).rgb*glass.z*falloff;
  }
  if(vegas+summer>.001) {
    vec3 glint=source(.5-uv*.37,5.25)*.14+source(.5-uv*.18,6.)*.145;
    vec3 aureole=glow+max(halo-.36,0.)*.26+max(wide-.32,0.)*.2;
    c+=vec3(1.4,.91,.39)*(aureole+glint)*glass.x*(vegas*(1.+shock.z)+summer*.87);
  }
  if(summer+bruges>.001) {
    // Ghosts track a bright patch in the upper field, fading into shade.
    vec2 sun=vec2(.68+.08*sin(time*.16)+motion.z*.12,.8);
    float strength=dot(source(sun,5.),luminance);
    vec2 ray=vec2(.5)-sun;
    vec2 z=(q-sun)*vec2(size.x/size.y,1.);
    vec3 wash=vec3(1.,.61,.18)*.32*exp(-3.6*length(z));
    for(int i=1;i<=4;i++){
      float k=float(i);
      float r=length((q-sun-ray*k*.62)*vec2(size.x/size.y,1.));
      wash+=mix(vec3(.35,.69,.6),vec3(.95,.36,.11),mod(k,2.))*
        (.06*(1.-smoothstep(.026*k,.029*k,r))+.09*exp(-abs(r-.028*k)*390.));
    }
    c+=wash*strength*summer*glass.x*2.3;
    float mist=noise(vec2(uv.x*3.+time*.08,uv.y*6.));
    c+=bruges*(.14*glow*vec3(1.,.84,.56)+vec3(.7,.83,.92)*.095*mist*exp(-abs(uv.y-.09)*4.));
  }
  float l=dot(c,luminance);
  vec3 graded=c;
  graded+=hollywood*(c*vec3(.12,-.015,-.16)+vec3(.017,.005,-.004));
  graded+=hk*(c*vec3(-.092,.106,.066)+vec3(.01,.025,.015)*(1.-smoothstep(.1,.45,l)));
  graded+=vegas*(c*vec3(.19,.035,-.19)+vec3(.014,.004,0.));
  graded+=bruges*(mix(c,vec3(l),.36)*vec3(.88,.947,.99)+vec3(.055,.067,.077)-c);
  graded+=ice*(c*vec3(-.106,-.025,.069)+vec3(.008,.015,.029));
  graded+=summer*(c*vec3(.17,.043,-.19)+vec3(.083,.043,.007));
  graded=(graded-.17)*(1.12-.21*bruges+.11*mono)+.17;
  graded=1.-exp(-max(graded,vec3(0.))*1.29);
  graded+=.13*smoothstep(.51,1.,graded);
  vec3 ungraded=c;
  c=mix(c,graded,finish.z);
  if(cel>.001) {
    vec2 d=1.08/size;
    vec3 dx=textureLod(film,q+vec2(d.x,0),.42).rgb-textureLod(film,q-vec2(d.x,0),.42).rgb;
    vec3 dy=textureLod(film,q+vec2(0,d.y),.42).rgb-textureLod(film,q-vec2(0,d.y),.42).rgb;
    float outline=smoothstep(.28,.64,max(length(dx),length(dy)));
    vec3 cartoon=ungraded*(1.+vec3(.04,.04,.06)*finish.z)+glow*glass.x;
    cartoon=mix(cartoon,vec3(.032,.019,.099),outline*(1.-smoothstep(.52,1.1,l))*.94);
    c=mix(c,cartoon,cel);
  }
  if(motion.y>.001 && cel<.999) {
    vec2 p=vec2(uv.x*size.x/size.y,uv.y-motion.z);
    vec3 streakColor=mix(vec3(.81,.88,.94),warm,hollywood+vegas+summer);
    c+=streakColor*airflow(p,motion.y,time)*motion.y*.68*(1.-cel)*smoothstep(.42,.91,radius);
  }
  if(ice>.001){
    float rim=max(abs(uv.x),abs(uv.y));
    float frost=noise(q*vec2(95.,46.))*.14+noise(q*302.)*.054;
    float frozen=smoothstep(.972,1.19,rim+frost);
    c=mix(c,vec3(.8,.89,.97),ice*(.085*edge+frozen*.49));
  }
  if(mono>.001) {
    float gust=noise(q*vec2(3.2,6.)-vec2(air.y*.034,time*.21));
    c=mix(c,vec3(.75),mono*air.x*gust*.18);
  }
  c=mix(vec3(dot(c,luminance)),c,1.+.18*finish.w);
  c*=1.-.086*dot(uv,uv)*(1.-.66*bruges);
  if(drop.a>.001) c=lensTint(c,drop);
  vec2 cell=gl_FragCoord.xy*min(1.,1150./size.y)+floor(time*24.)*vec2(32.8,67.3);
  float grain=random(floor(cell))+random(floor(cell*.683))-.998;
  c+=grain*(.042+.076*sqrt(max(l,0.))+.028*mono)*finish.y;
  float silver=clamp((dot(c,luminance)-.32)*1.37+.29,0.,1.);
  c=mix(c,vec3(silver),mono);
  c*=1.-min(.35,.29*tunnel+.2*shock.x*edge);
  if(shock.y>0.) {
    float curvature=.28*uv.x*uv.x;
    float upper=smoothstep(.0,.21,uv.y+curvature-1.31+1.47*shock.y);
    float lower=smoothstep(.0,.22,-uv.y+curvature-1.31+1.19*shock.y);
    c*=1.-.94*max(upper,lower);
  }
  pixel=vec4(max(c,vec3(.004)),1.);
}`;
