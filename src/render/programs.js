'use strict';

function createRenderTarget(gl, unit) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  }
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let width, height;
  return {
    resize(w, h) {
      width = Math.max(1, Math.round(w));
      height = Math.max(1, Math.round(h));
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    },
    begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
    },
    end() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    },
  };
}

function createPrograms(gl) {
  function prog(v, f) {
    let p = gl.createProgram();
    for (let [kind, src] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      let s = gl.createShader(kind);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const common = `
uniform vec3 eye,rt,up,fw;
uniform vec4 car,fx;
uniform vec2 lens;
uniform float clock;
uniform sampler2D tex;
vec4 project(vec3 a){
vec3 p=a-eye;float d=dot(p,fw);
return vec4(dot(p,rt)*lens.x,dot(p,up)*lens.y,d*1.00055-.19,d);}
float warp(float z){
float n=mod(floor(z/128.),17.),p=clamp((mod(z,128.)-16.)/96.,0.,1.);
float amp=n==0.?15.:n==1.?-21.:n==3.?11.:n==6.?-14.:n==7.?22.:n==11.?15.:n==13.?-22.:n==14.?14.:0.;
return 2.4*sin(z*.018)+1.2*cos(z*.033)+amp*sin(p*3.14159265)*sin(p*3.14159265);}
vec2 carSpace(vec3 p){vec2 t=p.xz-car.xy;return vec2(dot(t,vec2(car.w,-car.z)),dot(t,car.zw));}
float texNoise(vec2 x){return texture(tex,x/256.).r;}
float sq(float v){return v*v;}
uniform vec4 climateFX; // world wind XZ, monochrome, heat
uniform vec4 hazeFX; // fog density, Hollywood, rear monochrome, airborne snow
vec3 rearGrade(vec3 rgb) { return mix(rgb, vec3(dot(rgb,vec3(.299,.587,.114))), hazeFX.z); }
uniform vec3 fogCol;uniform vec4 weather;uniform float oldTown;uniform vec4 modeFX;
uniform vec4 dents; // front left/right, rear left/right
float panelDamage(vec2 point) {
  vec2 sides=mix(dents.zw,dents.xy,smoothstep(-1.3,1.3,point.y));
  return mix(sides.x,sides.y,clamp(.5+.49*point.x,0.,1.));
}
`;

  const sv = `out vec2 uv;
void main(){uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(uv,1.,1.);}`;
  const sky = prog(
    sv,
    common +
      `
in vec2 uv;out vec4 col;
void main(){
vec3 r=normalize(fw+rt*uv.x/lens.x+up*uv.y/lens.y);
vec2 p=vec2(atan(r.x,r.z),r.y);
float w=texNoise(p*3.+clock*.019)*.56+texNoise(p*11.-clock*.032)*.29+texNoise(p*27.)*.15;
float h=max(0.,r.y);
vec3 night=vec3(.017,.021,.028)+hazeFX.y*vec3(.012,.036,.091);
vec3 c=mix(fogCol,mix(night,vec3(.58,.625,.65),weather.x),smoothstep(-.015,.49,h));
c+=(w-.5)*(.052+.31*weather.x);
c+=weather.z*vec3(.62,.27,.18)*exp(-h*7.)*w;
if(weather.x<.98) {
  float moon=distance(r,normalize(vec3(.99,.225,.07)));
  vec3 silver=vec3(.41,.686,.955)*hazeFX.y;
  c+=silver*((1.-smoothstep(.028,.03,moon))+.63*exp(-moon*8.))*(.62+w*.43);
  for(int layer=0;layer<2;layer++){
    float index=float(layer);
    float tower=p.x*(21.+index*22.);
    float seed=texNoise(vec2(floor(tower)+.5,2.5+index));
    float roof=.022+seed*seed*(.215-index*.093);
    float mast=(1.-step(.023,abs(fract(tower)-.5)))*step(.77,seed);
    if(h<roof+.042*mast){
      vec2 f=vec2(tower*6.,p.y*207.);
      float light=step(.75,texNoise(floor(f)+.5))*step(.66,fract(f.x))*step(.53,fract(f.y));
      vec3 bulb=mix(vec3(.52,.38,.27),vec3(.184,.422,.62),step(.66,seed));
      vec3 facade=fogCol*(.7-index*.37)+bulb*light;
      facade+=vec3(.87,.133,.05)*mast*step(roof+.039,h);
      c=mix(c,facade,(1.-smoothstep(.2,.52,weather.x))*smoothstep(.002,.106,h));
    }
  }
}
if(modeFX.x>.01){
// A painted evening sky, with ridges of cumulus lit from below.
vec3 dusk=mix(vec3(1.19,.64,.38),vec3(.94,.40,.59),smoothstep(-.04,.145,h));
dusk=mix(dusk,vec3(.22,.32,.75),smoothstep(.093,.336,h));
dusk=mix(dusk,vec3(.033,.068,.349),smoothstep(.31,.7,h));
float disk=distance(r,normalize(vec3(.042,.207,1.)));
dusk+=vec3(.52,.22,.04)*exp(-disk*7.);
dusk=mix(dusk,vec3(1.38,1.22,.89),1.-smoothstep(.055,.057,disk));
vec2 cloud=p*vec2(6.,17.)+vec2(clock*.008,0.);
float billow=texNoise(cloud)*.54+texNoise(cloud*2.7)*.25+texNoise(cloud*6.3)*.13+texNoise(cloud*15.)*.08;
float value=billow+.089*sin(p.x*6.+h*13.)-.19*h;
vec3 pile=mix(vec3(.47,.34,.68),vec3(.98,.49,.60),smoothstep(.49,.72,value));
pile=mix(pile,vec3(1.16,.76,.56),smoothstep(.55,.571,value)*(1.-smoothstep(.57,.605,value)));
dusk=mix(dusk,pile,smoothstep(.544,.557,value)*.79);
float trail=abs(h-.26-.123*p.x);
dusk+=vec3(.51,.34,.26)*(1.-smoothstep(.0007,.0025,trail))*smoothstep(-.9,.22,p.x)*(1.-smoothstep(.23,.27,p.x));
for(int layer=0;layer<2;layer++){
float f=float(layer),q=p.x*(28.+16.*f),n=texNoise(vec2(floor(q)+.5,30.5+f));
float high=.031+.128*n*n+.023*(1.-f);
float top=high+step(.43,fract(q))*step(fract(q),.47)*.054*step(.7,n);
if(h<top){
vec3 tower=mix(vec3(.51,.33,.56),vec3(.278,.235,.456),f);
tower+=vec3(.189,.087,.025)*step(.73,fract(q));
tower+=vec3(.49,.33,.16)*step(.72,fract(h*174.))*step(.59,fract(q*6.))*step(.61,texNoise(floor(vec2(q*6.,h*174.))));
dusk=mix(dusk,tower,.81);}}
c=mix(c,dusk,modeFX.x);}
c=mix(c,vec3(.82,.84,.83)+.39*(w-.5),climateFX.z*.65);
c=mix(c,mix(fogCol,vec3(.62,.67,.71),h*.6)+(w-.5)*.24,oldTown*.8);
c+=climateFX.w*vec3(.33,.17,.028)*pow(max(0.,dot(r,normalize(vec3(-.6,.48,.7)))),9.);
col=vec4(rearGrade(c),1.);}`,
  );
  const post = prog(sv, filmShader);
  const rays = prog(sv, raysShader);
  const surface = createLensProgram(prog);
  const film = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, film);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (let a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE);
  const solid = prog(
    common +
      `
layout(location=0)in vec3 pos;
layout(location=1)in vec3 norm;
layout(location=2)in vec3 tint;
layout(location=3)in vec3 extra;
uniform bool vehicle,ground;uniform vec4 body;uniform vec2 poseFX;
uniform float steer,wheelAngle;
uniform mediump int role;
uniform vec3 steeringHub;
uniform vec4 dials;
uniform vec4 wiperAxis;
uniform vec3 cabPaint, cabStripe;
uniform vec4 axle,wheelRotation;
uniform float tireRadius;
uniform mat3 chassis;
uniform vec4 wheelTravel;
out vec3 wp,n,c,info;
void main(){
if(ground){
// Project a horizontal plane so the GPU can reject hidden fragments early.
vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
wp=vec3(eye.x+corner.x*640.,0.,eye.z+corner.y*640.);
n=vec3(0.,1.,0.);c=vec3(1.);info=vec3(0.);gl_Position=project(wp);return;}
wp=pos;n=norm;c=tint;info=extra;
if (extra.z == 38. || extra.z == 39.) {
  c = extra.z == 38. ? cabPaint : cabStripe;
  info.z = 2.;
}
if (vehicle && role == 1) {
  if (extra.z == 45.) {
    vec2 arm=wiperAxis.xy*extra.x+vec2(-wiperAxis.y,wiperAxis.x)*extra.y;
    wp+=vec3(arm.x,arm.y*wiperAxis.zw);
    info.z=29.;
  }
  if (extra.z == 41. || extra.z == 42.) {
    bool tach = extra.z == 41.;
    vec2 center = vec2(tach ? dials.x : dials.y, dials.z);
    float reading = tach ? dials.w : abs(fx.w) / 55.56;
    float angle = clamp(reading, 0., 1.) * 4.224 - 2.112;
    wp.xy = center + mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * (wp.xy - center);
    info.z = 4.;
  }
  if (extra.z == 29.) {
    vec3 vertical = normalize(vec3(0., .21, .045));
    vec2 spoke = vec2(pos.x - steeringHub.x, dot(pos - steeringHub, vertical));
    float a = steer * 1.72;
    vec2 turn = mat2(cos(a), -sin(a), sin(a), cos(a)) * spoke - spoke;
    wp += vec3(turn.x, 0., 0.) + vertical * turn.y;
  }
  if (extra.z == 30. || extra.z == 31.) {
    info.z = extra.z - 29.;
    int wheel = (pos.z > 0. ? 0 : 2) + (pos.x < 0. ? 0 : 1);
    vec2 center = vec2(tireRadius, pos.z > 0. ? axle.y : axle.w);
    float a = wheelRotation[wheel];
    mat2 rolling = mat2(cos(a), -sin(a), sin(a), cos(a));
    wp.yz = center + rolling * (wp.yz - center);
    n.yz = rolling * n.yz;
    wp.y += wheelTravel[wheel];
    if (pos.z > 0.) {
      vec2 hub = vec2(sign(pos.x) * axle.x, axle.y);
      mat2 lock = mat2(cos(wheelAngle), -sin(wheelAngle), sin(wheelAngle), cos(wheelAngle));
      wp.xz = hub + lock * (wp.xz - hub);
      n.xz = lock * n.xz;
    }
  } else {
    // Keep wheels and cabin fixed. Compress the bumper and fold the adjacent
    // sheet metal together in model space before applying suspension travel.
    if (abs(pos.z)>1.24 && pos.y<1.31) {
      float damage=panelDamage(pos.xz)*(1.-smoothstep(1.05,1.31,pos.y));
      float corner=smoothstep(1.98,2.88,abs(pos.z))*damage;
      float fold=smoothstep(1.62,2.36,abs(pos.z))*(1.-smoothstep(2.36,2.87,abs(pos.z)));
      wp.z-=sign(pos.z)*.31*corner;
      wp.x-=pos.x*.125*corner;
      wp.y+=damage*fold*.117-corner*.068;
      n=normalize(n+vec3(pos.x*.27*corner,corner*.17,sign(pos.z)*fold*damage*.4));
    }
    if (extra.z==38. || extra.z==39. || extra.z==5. || extra.z==6.) {
      info.xy = vec2(pos.z + pos.x*.74, pos.y);
    }
    wp.y -= axle.z;
  }
  wp = chassis * wp + vec3(body.x, poseFX.x + axle.z, body.y);
  n = chassis * n;
} else if (vehicle && role == 3) {
  wp.y -= poseFX.y;
  wp = chassis * wp + vec3(body.x, poseFX.x + poseFX.y, body.y);
  n = chassis * n;
} else if (vehicle) {
  wp.y += poseFX.y * wp.z + poseFX.x;
  wp.z -= poseFX.y * (pos.y - .42);
  mat2 rot = mat2(body.w, -body.z, body.z, body.w);
  wp.xz = rot * wp.xz + body.xy;
  n.xz = rot * n.xz;
}
if(extra.z==7.) {
  wp+=rt*extra.x;
  wp.xz+=climateFX.xy*(1.-extra.y)*(.053+.012*sin(clock*2.+pos.x*.55));
}
if(extra.z==27.) wp.xz+=climateFX.xy*extra.y*(.032+.01*sin(clock*4.+pos.x*2.));
if(extra.z==10.) wp.xz+=climateFX.w*vec2(.31,.18)*sin(clock*1.6+pos.x*.35+pos.z*.26);
 if(extra.z==26.)wp+=rt*extra.x*c.x+vec3(0.,extra.y*c.y,0.);
gl_Position=project(wp);}`,
    common +
      `
in vec3 wp,n,c,info;
uniform mediump int role;uniform float available;uniform vec3 lamps[10],beacons[12],neons[12];uniform sampler2D signs;
uniform vec4 signPlane[12]; // tangent in XZ, inverse width and height
uniform vec2 signTile[12];
uniform float rain;
uniform sampler2D pine;
uniform sampler2D gauges, rearImage;
uniform bool rearAvailable;
uniform bool depthOnly;
uniform vec3 practice; // centre Z, figure-eight radius, distance to barrier
uniform vec3 trafficFX; // brake lights, dithered opacity, spectral traffic
uniform bool phantom;
uniform vec4 flash;
uniform float airHeight;
uniform vec4 stopPoint;
uniform vec4 nextTurn;
uniform highp int fareCents;
out vec4 col;
vec3 taximeter(vec2 uv) {
  const int digits[10]=int[10](63,6,91,79,102,109,125,7,127,111);
  int index=clamp(int(uv.x*5.),0,4);
  int divisor=int[5](10000,1000,100,10,1)[index];
  int segments=digits[(fareCents/divisor)%10];
  if(index<2 && fareCents<divisor) segments=0;
  vec2 p=vec2(fract(uv.x*5.)-.46, uv.y-.5);
  float light=0.;
  int horizontal=p.y>.24?1:p.y<-.24?8:64;
  int vertical=p.x>0.?(p.y>0.?2:4):(p.y>0.?32:16);
  if((segments&horizontal)!=0 && abs(p.x)<.235) {
    float line=min(abs(p.y),abs(abs(p.y)-.42));
    light=1.-smoothstep(.028,.057,line);
  }
  if((segments&vertical)!=0 && abs(abs(p.y)-.21)<.156) {
    light=max(light,1.-smoothstep(.042,.095,abs(abs(p.x)-.27)));
  }
  if(index==2 && distance(p,vec2(.458,-.41))<.063) light=1.;
  return vec3(.065,.022,.012)+vec3(1.,.51,.075)*light;
}
void main(){
int kind=int(info.z+.5);
if(kind==46){
  if(length(vec2(fract(info.x*2.),info.y)-.5)>.5)discard;
  col=vec4(texture(gauges,info.xy).rgb,1.);
  return;
}
if(kind==47){
  if(rearAvailable){
    vec3 reflection=texture(rearImage,info.xy).rgb;
    col=vec4(reflection*vec3(.79,.88,.93)+vec3(.021,.036,.048),1.);
    return;
  }
  kind=3;
}
if(kind==43){
  col=vec4(taximeter(info.xy),1.);
  return;
}
if(depthOnly){
  // Cutout trees and blossoms need their alpha test in the colour pass.
  if(kind==7||kind==26)discard;
  col=vec4(0.);
  return;
}
vec3 worldPos=wp;
if(trafficFX.y>0. && trafficFX.y>fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
if(kind==0 && dot(worldPos-eye,fw)>=342.)discard;
vec3 N=normalize(n),V=normalize(eye-worldPos),base=c;
vec2 p=worldPos.xz;
float dist=length(worldPos-eye);
float mist=1.-exp(-sq(dist*(.0092+weather.y*.0035+hazeFX.w*.002)*hazeFX.x));
if(kind==28){
  float rubber=(.36+.36*c.r)*(.74+.26*texNoise(p*14.));
  col=vec4(.008,.009,.012,rubber*(1.-mist));
  return;
}
float heatMask=0.;
float canal=0.;
if(oldTown>.001){
  canal=oldTown*hazeFX.x*(.52+.48*texNoise(p*.061+clock*vec2(.068,.021)));
  mist+=min(1.-mist,canal*.22*smoothstep(5.,33.,dist)*exp(-abs(worldPos.y)*.31));
}
bool quiet=kind>=32&&kind<=37;if(quiet)kind-=20;
float day=weather.x,ice=weather.y,vegas=weather.z,hk=weather.w;
float wet=0.;float fine=0.;float glossy=0.;
bool courtyard=kind==44;
bool roadway=kind==0||kind==10||courtyard;
vec2 city;
float rough=0.;
if(roadway||kind==22) rough=texNoise(p*2.)*.52+texNoise(p*6.)*.32+texNoise(p*21.)*.16;
if(kind==7){
vec4 t=texture(pine,vec2(info.x/length(n)+.5,info.y));
if(t.a<.44)discard;base=t.rgb*(.43+.65*ice);N=normalize(vec3(V.x,.6,V.z));
}
if(roadway){
city=vec2(p.x-warp(p.y),p.y);
vec2 lanes=abs(mod(city+64.,128.)-64.);
vec2 blockIndex=abs(mod(floor(city/128.+.5)+8.,17.)-8.);
vec2 ext=3.*(1.-step(vec2(.5),abs(mod(blockIndex,4.)-2.)))+6.*(1.-step(vec2(.5),abs(blockIndex-4.)));
bool longitudinal=lanes.x-ext.x<lanes.y-ext.y;
float ex=longitudinal?ext.x:ext.y;
float crossing=longitudinal?lanes.y-ext.y:lanes.x-ext.x;
float across=longitudinal?lanes.x:lanes.y;
float along=longitudinal?p.y:city.x;
vec2 uv=vec2(across,along);
fine=texNoise(p*78.)-.5;
float sl=texNoise(uv*vec2(16.,.52))*.67+texNoise(uv*vec2(54.,4.1))*.33;
float fringe=(rough-.5)*1.4+(sl-.5)*.94+fine*.31;
float road=1.-smoothstep(7.28+ex,7.5+ex,across+ice*fringe);
float track=min(abs(across-2.2),abs(across-3.79));
float slush=smoothstep(.08,1.32,track+.68*fringe);
float detail=1.-smoothstep(40.,103.,dist);
float aa=clamp(.65*fwidth(across),.02,.16);
float doubleLine=1.-smoothstep(.055-aa,.055+aa,abs(across-.114));
float dashed=(1.-smoothstep(.05-aa,.05+aa,(ex>4.?min(abs(across-10.02),min(abs(across-3.34),abs(across-6.68))):ex>1.?min(abs(across-3.43),abs(across-6.86)):abs(across-3.72))))*step(3.54,mod(along,6.2));
float border=(1.-smoothstep(.061-aa,.061+aa,abs(across-6.99-ex)));
float walk=step(8.1,crossing)*step(crossing,10.18)*step(.44,fract(across*1.15))*step(across,6.88+ex);
vec3 paint=(vec3(1.,.69,.193)*doubleLine+vec3(.79,.808,.739)*(dashed+border))*smoothstep(10.,13.,crossing)+vec3(.53)*walk;
float tar=.054+.064*rough+fine*.063+.028*sl;
if(courtyard) {
  road=1.;
  paint=vec3(0.);
  slush=1.;
}
if(practice.z>0.){
  vec2 pad=p-vec2(0.,practice.x);
  float radius=practice.y;
  vec2 loop=vec2(abs(pad.x)-radius,pad.y);
  float arc=length(loop)-radius;
  float outer=length(pad)-practice.z*.72;
  float edge=practice.z-max(abs(pad.x),abs(pad.y));
  float stripe=step(.36,fract(atan(loop.y,loop.x)*5.093));
  float width=max(.045,fwidth(arc)*.65);
  float guide=1.-smoothstep(.115,.115+width,abs(arc));
  float shoulder=1.-smoothstep(.09,.09+width,abs(abs(arc)-6.));
  shoulder*=smoothstep(4.,13.,abs(pad.x));
  float line=min(abs(outer),abs(edge-3.));
  float runway=1.-smoothstep(.07,.07+width,abs(abs(pad.x)-3.4));
  runway*=smoothstep(14.,21.,abs(pad.y))*(1.-smoothstep(64.,72.,abs(pad.y)));
  float start=step(abs(pad.y+54.),1.)*step(abs(pad.x),3.4)*mod(floor(pad.x*2.)+floor(pad.y*2.),2.);
  float rail=1.-smoothstep(.13,.13+width,line);
  paint=vec3(1.45,.82,.16)*(guide*stripe+rail)+vec3(.97,.98,.91)*(shoulder+runway+start);
  float scuff=exp(-sq(arc*.23))+exp(-sq(outer*.21));
  tar=(.188+.082*rough+fine*.061)*(1.-scuff*(.27+.14*sin(arc*6.+rough*2.)));
  road=1.;
  slush=1.-scuff;
  detail=1.-smoothstep(58.,145.,dist);
}
vec3 asphalt=vec3(tar)*vec3(.89,.94,.93)+paint*clamp(.18+rough*1.31+fine,.05,1.)*detail*(1.-oldTown);
vec2 stone=city*vec2(3.23,5.12);stone.x+=floor(stone.y)*.5;
vec2 tile=abs(fract(stone)-.5);
float pave=practice.z>0.?0.:oldTown*detail;
float joint=smoothstep(.364,.5,max(tile.x,tile.y));
asphalt=mix(asphalt,vec3(.96,.93,.86)*(.36+.123*texNoise(floor(stone)+.5)+fine*.122-.135*joint),pave);
float frost=.68+.31*rough+.143*fine;
asphalt=mix(asphalt,asphalt*.68+vec3(.61,.68,.7)*(.18+.62*slush+.4*fringe),ice);
if(practice.z>0.)asphalt+=paint*detail*(.55+oldTown+.48*ice);
vec3 sidewalk=vec3(.29+.099*rough+.076*fine)*(.76+.24*step(.023,min(fract(p.x),fract(p.y))));
base=mix(mix(sidewalk,vec3(frost),ice),asphalt,road);
float pools=texNoise(p*.47)*.53+texNoise(p*1.6)*.24+sl*.23;
float water=smoothstep(.34,.62,pools);
wet=road*(.16+.86*hazeFX.y+.6*hk+.14*ice+.12*oldTown)*(.32+.87*water);
heatMask=road*smoothstep(11.,52.,dist)*(1.-smoothstep(122.,198.,dist));
fine=.41*fine+.7*(rough-.5);
vec2 bumps=vec2(.14*fine,.12*(texNoise(p*31.)-.49))*(1.-.56*water);
if(rain>.01 && dist<24. && wet>.32){
  // Ripples spread from stable points in puddles as the car moves past them.
  vec2 grid=p*1.65;
  vec3 seed=textureLod(tex,(floor(grid)+.5)/256.,0.).rgb;
  vec2 radial=fract(grid)-.5-(seed.xy-.5)*.49;
  float phase=fract(clock*1.73+seed.z);
  float wave=1.-smoothstep(.0,.046,abs(length(radial)-phase*.34));
  bumps+=radial*(wave*(1.-phase)*min(1.,rain)*water*.66)*(1.-smoothstep(15.,24.,dist));
}
N=normalize(vec3(bumps.x,1.,bumps.y));
}
vec3 win=vec3(0.);
if(kind>=12&&kind<=17){
vec2 wallUV=vec2(abs(N.z)>.55?p.x:p.y,worldPos.y);
float shade=texNoise(wallUV*.53)*.18+texNoise(wallUV*9.)*.12+.78;
vec2 cell=wallUV/vec2(kind==13?2.32:2.9,kind==13?2.9:3.29);
vec2 uv=fract(cell);
float lit=texNoise(floor(cell)+.5+floor(vec2(dot(p,N.xz),7.)));
float layer=worldPos.y;
vec2 bricks=wallUV*vec2(2.67,6.7);bricks.x+=floor(bricks.y)*.5;
base*=shade*(.86+.18*texNoise(floor(bricks)+.5)-.15*step(.94,max(fract(bricks.x),fract(bricks.y))));
if(kind==16)base*=.76+.25*step(.044,min(uv.x,uv.y));
if(kind==17)base*=.64+.42*step(.19,fract(cell.x*18.));
float w=kind==13?.25:kind==15?.425:kind==17?.315:.295;
float v=kind==13?.36:.285;
vec2 f=abs(uv-.5);
if(kind==13&&uv.y>.65)f.x+=pow(uv.y-.65,2.)*2.66;
if(f.x<w+.037&&f.y<v+.043&&layer>3.4){
base*=.32;
if(f.x<w&&f.y<v){
base=vec3(.067,.098,.116);
float frame=step(.014,f.x)*step(.01,abs(uv.y-.59));
float shade2=(.69+.28*step(.41,fract(uv.y*21.)))*(.69+uv.y*.42);
float power=smoothstep(.64,.72,lit);
if(kind==16)power=smoothstep(.87,.89,lit);
if(kind==15)power=.66+.29*lit;
vec3 light=lit>.875?vec3(.35,.63,.586):vec3(.955,.663,.345);
if(kind==15)light=vec3(1.,.53,.12);
light=mix(light,vec3(1.,.61,.21)*1.44,ice);
win=light*power*frame*shade2*(.29+.67*texNoise(floor(cell)+4.5))*(1.-day*.66);
if(f.x<.016||f.y<.012)base*=.45;
}}
if(layer<3.33&&kind!=16&&kind!=13){
vec2 frame=abs(fract(wallUV*vec2(.65,.32))-.5);
if(frame.x<.465&&frame.y<.383){
base*=.13;
float shop=texNoise(floor(wallUV*vec2(.33,.31))+.5);
vec3 tint=mix(vec3(.934,.622,.29),vec3(.394,.763,.917),step(.58,shop));
float parallax=dot(V.xz,vec2(N.z,-N.x));
vec2 shelf=wallUV+vec2(parallax,-V.y)*.71;
float items=texNoise(floor(shelf*vec2(3.5,2.1))+.5);
float shade2=smoothstep(.03,.24,fract(shelf.y*2.1));
float blinds=step(2.16,layer)*step(.32,fract(layer*16.));
float frameLight=1.-smoothstep(.006,.034,abs(frame.x-.424));
win=tint*(.113+shop*.42)*(.51+frame.y)*(1.-.69*day)*
    (.35+items*.78*shade2)*(1.-blinds*.71);
win+=.195*frameLight*tint;
if(worldPos.y>2.53)win+=.278*tint;
}}
}
if(quiet){win*=.124;base*=.66;}
float sun=max(0.,dot(N,normalize(vec3(-.61,.52,.47))));
vec3 moon=mix(vec3(.157,.171,.177)+hazeFX.y*vec3(.035,.114,.234),vec3(.68,.714,.76),day);
vec3 color=base*moon*(.47+.52*max(0.,N.y)+sun*(.44-.31*oldTown))+win;
if(roadway){
  float fres=1.-smoothstep(.08,.81,V.y);
  color+=wet*(.21+fres)*fogCol*(.48+.65*fine);
}
if(practice.z>0. && roadway){
  vec2 groundUV=p-vec2(0.,practice.x);
  float flood=.37+.12*cos(groundUV.x*.083)*cos(groundUV.y*.083);
  color+=base*flood*(1.-day)*mix(vec3(1.,.79,.56),vec3(.39,.89,.98),hk);
}
color+=base*climateFX.w*vec3(.31,.16,.034)*sun;
if(kind==2||kind==3){
vec3 R=reflect(-V,N);
float fres=pow(1.-abs(clamp(dot(N,V),-1.,1.)),3.);
float bands=smoothstep(-.03,.37,R.y);
vec3 skyColor=vec3(.098,.191,.295)+.36*day;
vec3 env=mix(vec3(.015,.019,.022),skyColor,bands)*(.61+texNoise(R.xz*5.)*.42);
env+=vec3(.66,.82,.89)*(.29*exp(-abs(R.y-.24)*46.)+.63*pow(max(0.,dot(R,normalize(vec3(-.4,.55,.8)))),22.));
if(role==1){
  // Parallax on painted metal and glass from a coarse reflected city block.
  vec2 wall=p+R.xz*(12./max(.37,length(R.xz)));
  vec2 windows=vec2(wall.x+wall.y,R.y*19.+worldPos.y)*vec2(.34,.38);
  float lit=texNoise(floor(windows)+.5);
  float pane=(1.-smoothstep(.24,.38,abs(fract(windows.x)-.5)))*
             (1.-smoothstep(.18,.32,abs(fract(windows.y)-.5)));
  float low=1.-smoothstep(.44,.8,R.y);
  env+=mix(vec3(.53,.808,1.),vec3(.955,.649,.359),step(.83,lit))*
       pane*smoothstep(.52,.89,lit)*low*smoothstep(.01,.13,R.y)*(.63-.43*day);
  env+=vec3(.19,.317,.434)*low*exp(-abs(R.y-.09)*28.);
}
color=base*(.284+.44*day+.135*max(N.y,0.))+env*(kind==2?.34:.53)+env*fres*.61;
glossy=1.;
}
vec3 orange=mix(vec3(1.,.838,.484),vec3(.34,1.,.73),hk);
orange=mix(orange,vec3(1.09,.83,.496),hazeFX.y);
orange=mix(orange,vec3(.58,.78,1.32),ice);
for(int i=0;i<10;i++){
vec3 L=lamps[i]-worldPos;float d=dot(L,L);if(d>625.)continue;
vec3 l=L*inversesqrt(max(.01,d));float v=max(0.,dot(N,l));float area=max(0.,1.-d/625.);
color+=base*orange*v*29./(d+29.)*area*(1.-.69*day);
if(wet>0.||glossy>0.){
vec3 H=normalize(V+l);float gloss=max(0.,dot(H,N));
color+=orange*area*(wet*(.47+fine*1.32)*pow(gloss,132.)+glossy*(pow(gloss,24.)*.264+1.09*pow(gloss,222.)))*(1.-.75*day);
}}
if((roadway||glossy>.5||kind==1)&&dist<115.){
vec2 rv=normalize(V.xz+vec2(.00001));
float wobble=(texNoise(p*vec2(4.,12.))-.5)*.032+fine*.062;
float grain=texNoise(p*(vec2(3.)+abs(rv)*14.));
float slope=eye.y/max(1.,length(eye.xz-p));
for(int i=0;i<12;i++){
vec3 b=beacons[i]-worldPos;
float d=dot(b,b);
if(d>3200.)continue;
vec3 hgl=neons[i];
if(roadway){
float dif=dot(b.xz,vec2(-rv.y,rv.x))/max(1.,length(b.xz))+wobble;
float dep=dot(-rv,b.xz);
float height=dep*slope-b.y;
float beam=1./(1.+sq(dif)*298.+sq(height)*.153);
float reflection=(beam*.69+beam*beam*.48+.004)*smoothstep(-.7,1.,dep)*max(0.,1.-d/3200.);
float ripple=.45+fine*.78+grain*.59;
color+=wet*hgl*reflection*ripple;
if(signPlane[i].z>0. && wet>.22 && dep>0. && d<2304. && beam>.018){
  // Intersect the reflected eye ray with the actual sign. Use its atlas
  // lettering even when the light box itself lies outside the camera view.
  vec4 panel=signPlane[i];
  vec2 normal=vec2(-panel.y,panel.x);
  vec3 ray=reflect(-V,normalize(vec3(N.x*.34,1.,N.z*.34)));
  float facing=dot(ray.xz,normal);
  float depth=abs(facing)>.035 ? dot(b.xz,normal)/facing : -1.;
  if(depth>0. && depth<60.){
    vec3 hit=ray*depth-b;
    vec2 uv=vec2(sign(facing)*dot(hit.xz,panel.xy),-hit.y)*panel.zw+.5;
    if(panel.z>panel.w)uv=uv.yx;
    if(all(lessThan(abs(uv-.5),vec2(.5)))) {
      float glyph=textureLod(signs,(signTile[i]+clamp(uv,.03,.97))*.125,2.7+.033*depth).r;
      color+=hgl*wet*ripple*glyph*.76*(1.-smoothstep(28.,48.,depth));
    }
  }
}
}else{
vec3 l=normalize(b);
color+=hgl*(base*.27+vec3(.016))*max(dot(l,N),0.)*25./(d+22.);
color+=hgl*glossy*pow(max(0.,dot(normalize(l+V),N)),78.)*.53;
}}}

if(kind==23){
float m=texNoise(p*14.);
color=vec3(.103,.137,.164)*(.51+m*.55)+vec3(.11,.25,.32)*(.35+.4*sin(p.y*.26))*(.3+m);
}
if(kind==24){
  float rip=texNoise(p*vec2(.49,3.8)+clock*.26)*.51+
            texNoise(p*vec2(2.63,9.12)-clock*.42)*.34+texNoise(p*19.)*.15;
  float streak=.5+.5*sin(p.x*1.54+2.6*rip);
  color=mix(vec3(.014,.036,.082),vec3(.078,.262,.312),rip);
  color+=vec3(.982,.507,.169)*streak*smoothstep(.51,.81,rip);
}
vec2 b=carSpace(worldPos);
if(kind!=2&&kind!=3){
float z=b.y-2.;float above=worldPos.y-modeFX.z-modeFX.w*b.y-airHeight;
float beam=exp(-sq((abs(b.x)-.79)/max(.45,.24*z+.47)))*smoothstep(-.25,.5,z)*(1.-smoothstep(8.,39.,z));
float rays=beam*fx.x*(1.-smoothstep(.68,1.53+max(0.,z)*.08,above));
color+=(base+.047)*vec3(.65,.854,1.)*rays*1.57*(1.-day*.73)/(1.+airHeight*.33);
float tail=exp(-sq((abs(b.x)-.69)/(.37+abs(b.y)*.085))-.42*abs(b.y+2.38))*smoothstep(1.8,2.52,-b.y);
color+=vec3(1.,.032,.014)*tail*(.24+fx.y*.59)*(.46+wet+fine)*exp(-abs(above));
if(roadway||kind==23){
float ao=length(max(abs(b)-vec2(.88,2.02),0.));
color*=1.-(.886/(1.+airHeight*.57))*(1.-smoothstep(0.,.81+.45*airHeight,ao));
}}
if(roadway && stopPoint.w!=0. && dist<126.) {
  vec3 guide=stopPoint.w>0.?vec3(.123,1.,.764):vec3(1.,.624,.086);
  // Follow the exit lane in unwarped city coordinates so the chevrons lie on the road.
  vec2 junction=city-nextTurn.xy;
  float along=dot(junction,nextTurn.zw);
  float lateral=abs(dot(junction,vec2(nextTurn.w,-nextTurn.z))-3.);
  if(lateral<2.4 && along>-4. && along<11.){
    float arrow=along+lateral*.86;
    float edge=abs(mod(arrow+1.9,3.8)-1.9);
    float fade=(1.-smoothstep(1.95,2.4,lateral))*(1.-smoothstep(64.,104.,dist));
    fade*=smoothstep(-2.,-.8,arrow)*(1.-smoothstep(8.5,9.5,arrow));
    color+=guide*fade*(.73*(1.-smoothstep(.3,.52,edge))+.33*exp(-edge*1.6));
  }
  // The pickup bay follows the warped road grid, even on bends.
  vec2 bay=abs(city-stopPoint.xy);
  if(stopPoint.z==0.) bay=bay.yx;
  if(bay.x<3. && bay.y<8.) {
    vec2 side=bay-vec2(1.47,6.42);
    float edge=max(side.x,side.y);
    float stroke=.083+.001*dist;
    float line=1.-smoothstep(stroke*.51,stroke,abs(edge));
    float bracket=max(step(5.18,bay.y),step(.74,bay.x)*step(6.26,bay.y));
    float dash=step(.49,fract(bay.y*.63))*.46;
    color=mix(color,guide,line*max(bracket,dash));
    color+=guide*(.213*exp(-abs(edge)*3.)+.083*step(edge,0.));
  }
}
if(kind==11)color*=.71+.27*texNoise(p*3.)+.18*texNoise(p*37.);
if(kind==10) {
  float leaves=texNoise(p*2.8+vec2(.13,.21)*clock)*climateFX.w;
  color*=1.-(.76-.37*leaves)*exp(-dot(info.xy,info.xy)*4.9);
}
if(kind==22)color=vec3(.133,.216,.229)+.19*rough+.036*sin(p.y*31.+rough*8.+clock*2.);
if(kind==22)color=mix(color,fogCol,clamp(canal*.49,0.,.75));
if(kind==19)color=c*(.17+.83*available);
if(kind==4)color=c*(1.-.37*day);
if(kind==20||kind==21){float glyph=texture(signs,info.xy).r;color=c*glyph*(kind==21?.16+.84*available:1.);color+=vec3(.025,.012,.01);}
if(kind==4||kind==20) {
  color=mix(color,vec3(color.r+.034*color.b,color.g*.966,color.b*.89),hazeFX.y);
  vec3 marquee=mix(vec3(1.27,.1,.036),vec3(1.26,.79,.19),smoothstep(.2,.7,c.g));
  color=mix(color,marquee*max(color.r,max(color.g,color.b)),vegas*.88);
}
if(role==2)color+=base*.43;
if(kind==5)color=c*(1.+(role==1?fx.y:trafficFX.x)*1.33);
if(kind==29)color+=base*.41;
if(kind==6)color=c*(.15+.85*(role==1?fx.x:1.));
if(kind==8)color=c*(.13+fx.y);
if(kind==9)color=c*(.06+fx.z);
if(kind==40)color=c*(.12+step(.35,-fx.w));
if(role==1 && info.y>0. && (kind==2 || kind==5 || kind==6)){
  // Worn clear coat and exposed primer stay on the panel as the body rolls.
  float damage=panelDamage(b)*smoothstep(.47,1.56,abs(b.y));
  if(damage>.05){
    vec2 scuff=vec2(info.x,info.y+.033*info.x);
    float grain=texNoise(scuff*vec2(5.,146.));
    float gouge=texNoise(scuff*vec2(1.9,6.6));
    float abrasion=smoothstep(.64,.86,grain+gouge*.43);
    float wear=damage*abrasion*(1.-smoothstep(.88,1.12,info.y));
    color=mix(color,vec3(.17,.18,.19)+.58*smoothstep(.71,.91,grain),wear);
    if(kind==5||kind==6)color*=1.-damage*.74;
  }
}
color+=vec3(.39,.26,.25)*flash.w*exp(-length(flash.xyz-worldPos)*.033)*base;
if(kind==25)color=c*(.44+.78*step(.22,dot(N,normalize(vec3(.56,.68,-.48)))));
if(kind==26){
vec2 uv=info.xy;
vec2 t=uv*vec2(5.,4.)+c.z*27.;
float noise=texNoise(t)*.55+texNoise(t*3.7)*.3+texNoise(t*14.1)*.15;
float m=dot(uv,uv)+(.53-noise)*.94;
if(m>.74)discard;
float v=noise+uv.y*.21+uv.x*.085-m*.13;
vec3 tint=mix(vec3(.40,.143,.32),vec3(.78,.29,.49),step(.33,v));
tint=mix(tint,vec3(1.02,.556,.686),step(.5,v));
tint=mix(tint,vec3(1.16,.844,.809),step(.69,v));
col=vec4(mix(tint,fogCol,mist),1.);return;}
if(modeFX.x>.01){
vec3 cel=vec3(.058,.066,.16)+color*vec3(.87,.86,1.14);
if(kind==2||kind==3)cel=mix(vec3(.09,.043,.145),c,step(.08,N.y)*.47+.33)+.34*step(.48,color);
if(kind==14||kind==1||kind==11){
float face=dot(N,normalize(vec3(-.44,.36,.68)));
vec3 tint=mix(vec3(.13,.152,.336),vec3(.56,.288,.425),step(.21,face));
cel=tint*(.39+min(1.,length(c))*.48)+color*.74;
if(kind==14)cel+=step(.26,color)*vec3(.22,.12,.054);}
if(roadway)cel=vec3(.095,.097,.205)+color*.8;
if(kind==25)cel=color*1.14+vec3(.027,.015,.047);
color=mix(color,cel,modeFX.x);}
if((phantom && role==1) || trafficFX.z>0.){
  float rim=sq(1.-abs(dot(N,V)));
  float scan=sin(worldPos.y*64.+b.y*1.6);
  vec3 spectral=mix(vec3(.21,.46,1.),vec3(.16,1.,.89),.5+.5*scan);
  float power=role==1?.68:trafficFX.z;
  color=mix(color,color*.48+spectral*(.37+1.6*rim+.09*scan),power);
}
vec3 sceneColor=mix(color,fogCol,mist*(kind==25?.31:kind==4||kind==20?.86:1.));
col=vec4(rearGrade(sceneColor),1.-heatMask*climateFX.w);
}`,
  );
  const particle = prog(
    common +
      `
layout(location=0)in vec3 pos;layout(location=1)in vec3 rgb;layout(location=2)in vec3 detail;layout(location=3)in vec2 corner;
out vec3 c;out vec2 uv;flat out float style;
flat out vec3 scattered;
void main(){
vec2 v=corner;
vec4 center=project(pos);if(detail.z==3.) v.x+=v.y*.24*detail.y/detail.x;
if(detail.z==2.) {
  vec2 air=climateFX.xy-car.zw*fx.w;
  v.x+=v.y*clamp(dot(air,rt.xz)*.023,-.74,.74);
  v+=v.y*clamp(dot(air,fw.xz)*.008,-.36,.36)*center.xy/max(.2,center.w);
}
if(detail.z==4.) {
  float angle=pos.x+clock*2.+sin(pos.z*.31+clock*2.5);
  v=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*v;
}
uv=corner;style=detail.z;
if(style==11.) {
  // Soft contact shadows share the particle pass. The last two colour
  // components hold the orientation of the footprint on the road.
  vec3 point=pos;
  point.xz+=mat2(rgb.y,-rgb.z,rgb.z,rgb.y)*(corner*detail.xy);
  c=vec3(rgb.x*(1.-smoothstep(34.,52.,center.w)));
  gl_Position=project(point);
  return;
}
if(style==9. || style==10.) {
  // A cone through the lamp axis and perpendicular to the eye ray. The
  // interpolated depth lets nearby pedestrians and bodywork occlude the fog.
  float reach=.5-.5*corner.y;
  vec3 axis=style==9.?vec3(0.,-1.,0.):normalize(vec3(car.z,modeFX.w*car.w-.026,car.w));
  vec3 side=cross(axis,pos-eye);
  float width=detail.x*(.085+.915*reach);
  vec3 point=pos+axis*(reach*detail.y)+normalize(side+vec3(.00001))*corner.x*width;
  float angle=length(side)/max(.01,distance(eye,pos));
  c=rearGrade(rgb)*smoothstep(.025,.35,angle)*(1.-smoothstep(33.,80.,center.w));
  gl_Position=project(point);
  return;
}
if(style==7.){
  // Collapse invisible billboards before they can fill the screen near the camera.
  v*=step(2.,center.w);
  c=vec3(rgb.x*smoothstep(2.,6.5,center.w),rgb.yz);
  vec2 tail=carSpace(pos);
  float red=exp(-sq(abs(tail.x)-.85)*.45-sq(tail.y+2.9)*.26);
  scattered=vec3(.38,.048,.009)*red*(.39+fx.y*.61);
  scattered+=vec3(.048,.1,.125)*hazeFX.y*clamp(pos.y*.52,0.,1.);
}else if(style==8.) {
  v*=step(1.,center.w);
  c=rgb;
}else c=rearGrade(rgb)*(1.-smoothstep(112.,245.,center.w));
gl_Position=center+vec4(v*detail.xy*lens,0.,0.);
}`,
    common +
      `
in vec3 c;in vec2 uv;flat in float style;
flat in vec3 scattered;
out vec4 col;
void main(){
float d=dot(uv,uv);float a=0.;
if(style==11.) {
  col=vec4(0.,0.,0.,c.x*(1.-smoothstep(.06,1.,d)));
  return;
}
if(style==9.||style==10.) {
  float reach=.5-.5*uv.y;
  float shaft=sq(max(0.,1.-uv.x*uv.x))*smoothstep(.0,.08,reach);
  float core=(1.-smoothstep(.0,.7,abs(uv.x)))*(1.-reach);
  float fog=shaft*(.59+.41*core)*(1.-smoothstep(.0,1.,reach));
  col=vec4(c*fog,0.);
  return;
}
if(style==8.) {
  float x=abs(uv.x);
  float aa=clamp(fwidth(x),.008,.1);
  float arrow=max(x-.67,abs(uv.y+.42-.68*x)-.149);
  float tip=length(uv-vec2(0.,.383))-.21;
  float edge=min(arrow,tip);
  float body=1.-smoothstep(-aa,aa,edge);
  float outline=1.-smoothstep(.067-aa,.067+aa,edge);
  vec3 light=mix(vec3(.045,.044,.067),c,body);
  col=vec4(light*outline,outline);
  return;
}
if(style==7.){
  if(d>=1. || c.x<.001) discard;
  float age=c.z;
  vec2 seed=vec2(193.,79.)*c.y;
  vec2 q=uv*2.7+seed-vec2(age*1.6,age*3.1);
  q.x+=uv.y*(age-.5)*sign(c.y-.5);
  vec2 curl=texture(tex,q/256.).rg-.5;
  float cloud=texNoise(q*1.39+curl*2.4)*.6+texNoise(q*3.9-curl*2.1)*.28+texNoise(q*8.6)*.12;
  float edge=d+.68*(.5-cloud);
  float alpha=c.x*(1.-smoothstep(.08,1.,age))*(1.-smoothstep(.04,.94,edge))*(.23+1.23*cloud);
  vec3 smoke=mix(vec3(.42,.46,.54),vec3(.84,.84,.83),weather.x);
  smoke=mix(smoke,vec3(.79,.88,.99),weather.y*.74);
  smoke+=scattered;
  smoke*=.65+.54*cloud+.16*uv.y;
  col=vec4(rearGrade(smoke)*alpha,alpha);
  return;
}
if(style<.5)a=max(0.,exp(-d*4.)-.019);
else if(style<1.5)a=(1.-smoothstep(.16,1.,d))/(1.+d*18.)+.55*exp(-d*280.);
else if(style<2.5) a=(1.-smoothstep(.07,.99,d))*(.82+.18*cos(atan(uv.y,uv.x)*6.));
else if(style<3.5) a=1.-smoothstep(.12,.98,d);
else if(style==6.) {
  vec2 p=abs(mat2(.839,-.545,.545,.839)*uv);
  float major=exp(-p.y*95.)*(1.-smoothstep(0.,.98,p.x));
  float minor=exp(-p.x*81.)*(1.-smoothstep(0.,.62,p.y));
  a=1.38*major+.62*minor;
}
else {
  if(style<4.5) {
    float leaf=abs(uv.y+.2*sin(uv.x*3.))+.79*abs(uv.x);
    a=1.-smoothstep(.64,.81,leaf);
  } else {
    float wing=abs(uv.y-.64*abs(uv.x)+.29);
    a=(1.-smoothstep(.08,.27,wing))*(1.-smoothstep(.57,1.,abs(uv.x)));
  }
  col=vec4(c*a,a*.91);
  return;
}
col=vec4(c*a,0.);}`,
  );
  const uniforms = new Map();
  function loc(program, key) {
    if (!uniforms.has(program)) uniforms.set(program, new Map());
    const addresses = uniforms.get(program);
    if (!addresses.has(key)) addresses.set(key, gl.getUniformLocation(program, key));
    return addresses.get(key);
  }
  return { sky, solid, particle, film, post, surface, rays, loc };
}
