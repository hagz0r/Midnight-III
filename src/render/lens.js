'use strict';

// Material IDs are also used by the optics shader. The lens holds only local
// surface detail. Refraction samples the live scene in the normal post pass.
function createLensSurface({ weather, camera, art, session, taxi }, gl, program) {
  const { rnd, smooth, clamp, sub } = GameMath;
  const water = 1,
    mud = 2,
    snow = 3,
    condensation = 4,
    dust = 5,
    blood = 6;
  const capacity = 104;
  const data = new Float32Array(capacity * 8);
  const target = createRenderTarget(gl, 4);
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  const aspectLocation = gl.getUniformLocation(program, 'aspect');
  const cabinLocation = gl.getUniformLocation(program, 'cabin');
  const planeLocation = gl.getUniformLocation(program, 'pane');
  const glass = windscreen(taxi.handling);
  const blade = new Float32Array([1, 0, glass.height[1] / glass.length, glass.height[2] / glass.length]);
  let cabin = false;
  let sweep = 0;
  let rest = 0.9;
  let aspect;
  let drops = [];
  let wait = 0;

  function resize(w, h) {
    aspect = w / h;
    const height = Math.min(800, h);
    target.resize(height * aspect, height);
  }

  function spawn(kind, side = 0) {
    if (drops.length >= capacity) return;
    let u = rnd(),
      v = rnd();
    const seed = rnd();
    const edge = kind !== water || (!cabin && seed > 0.6);
    if (edge) u = (side || (u > 0.5 ? 1 : -1)) > 0 ? 0.81 + 0.19 * rnd() : rnd() * 0.19;
    else if (!cabin && Math.abs(u - 0.5) < 0.24 && Math.abs(v - 0.5) < 0.23) v = 0.76 + rnd() * 0.24;
    let radius = 0.003 + seed ** 3 * 0.019;
    if (kind === condensation) radius = 0.07 + 0.12 * seed;
    if (kind === snow) radius = 0.009 + 0.012 * seed;
    if (kind === dust) radius = 0.003 + 0.005 * seed;
    if (cabin && kind === water) radius *= 0.72;
    const life = kind === snow ? 2 + rnd() * 2 : 3.2 + rnd() * 5;
    drops.push({
      kind,
      u,
      v,
      radius,
      seed,
      life,
      age: 0,
      alpha: 0.42 + 0.5 * rnd(),
      du: (rnd() - 0.5) * 0.001,
      dv: -rnd() * 0.002,
      fade: 1,
      source: kind === mud || kind === blood ? -1 : (art.preview?.region ?? weather.region),
    });
  }

  // The pane is projected once per frame. Every bead then moves with the
  // physical windscreen through a bend, a jump or a glance to the side.
  function projectGlass({ eye, rt, up, fw, zoom }) {
    const frame = VehicleBody.axes(taxi);
    const [x, y, z] = glass.foot;
    const pivot = VehicleBody.attachment(taxi, frame, x, z, y - taxi.handling.originHeight);
    const vertical = VehicleBody.offset(frame, 0, glass.height[2], glass.height[1]);
    const { dot } = VehicleBody;
    const project = (v) => [dot(v, rt) * zoom / aspect, dot(v, up) * zoom, dot(v, fw)];
    gl.uniformMatrix3fv(planeLocation, false, [
      ...project([frame.right[0], frame.right[2], frame.right[1]]),
      ...project([vertical[0], vertical[2], vertical[1]]),
      ...project(sub(pivot, eye)),
    ]);
  }

  function parkWipers() {
    sweep = 0;
    rest = 0.9;
    blade[0] = 1;
    blade[1] = 0;
  }

  function clear() {
    drops = [];
    wait = 0;
    parkWipers();
  }

  function wipe(dt) {
    const wet = Math.max(weather.rain, weather.snow * 0.48);
    if (wet > 0.08) rest -= dt;
    if (!sweep && rest > 0) return;
    const previous = sweep;
    sweep = Math.min(1, sweep + dt * 0.97);
    const angleAt = (t) => 0.745 * (1 - Math.cos(t * 2 * Math.PI));
    const angle = angleAt(sweep);
    blade[0] = Math.cos(angle);
    blade[1] = Math.sin(angle);
    const from = Math.min(angleAt(previous), angle) - 0.022;
    const to = (previous < 0.5 && sweep >= 0.5 ? angleAt(0.5) : Math.max(angleAt(previous), angle)) + 0.022;
    // Cover the entire swept arc between frames, including a change of direction.
    for (const drop of drops) {
      if (drop.kind !== water && drop.kind !== snow) continue;
      const x = (drop.u - 0.5) * (1.64 - 0.27 * drop.v);
      const y = drop.v * glass.length;
      for (const pivot of glass.pivots) {
        const radius = Math.hypot(x - pivot, y);
        if (radius < glass.inner || radius > glass.outer) continue;
        const theta = Math.atan2(y, x - pivot);
        if (theta >= from && theta <= to) drop.fade = 0;
      }
    }
    if (sweep === 1) {
      sweep = 0;
      rest = 0.36 + 0.73 * (1 - camera.speed) + 1.31 * (1 - clamp(wet));
    }
  }

  function update(dt) {
    const { profile, rain, snow: flakes, mono, summer } = weather;
    const amount = profile.lensDroplets;
    const speed = camera.speed;
    const reduced = art.options.reducedMotion;
    const region = art.preview?.region ?? weather.region;
    for (const event of session.events) {
      if (event.type !== 'impact' || event.impulse < 17 || reduced || rnd() > 0.32 * amount) continue;
      const kind = art.options.blood && rnd() < 0.32 ? blood : mud;
      const edge = -Math.sign(event.side) || (rnd() > 0.5 ? 1 : -1);
      for (let i = 0; i < 4; i++) spawn(kind, edge);
    }
    const rainRate = rain * (cabin && !reduced ? 52 + speed * 42 : 6 + speed * 7);
    const snowRate = flakes * (3 + speed * 4);
    const rate = (rainRate + snowRate + (mono * weather.gust + summer * 0.24) * 2) * amount;
    wait -= dt * rate;
    while (rate > 0 && wait <= 0) {
      wait += 0.19 + rnd() * 1.4;
      if (region === 0) spawn(water);
      if (region === 4) spawn(rnd() < 0.22 ? condensation : snow);
      if (region === 5 || region === 7) spawn(dust);
    }
    for (const drop of drops) {
      drop.age += dt;
      if (drop.source >= 0 && drop.source !== region) drop.fade -= dt / 1.25;
      if (drop.kind === blood && !art.options.blood) drop.fade = 0;
      if (drop.kind === snow && drop.age > drop.life * 0.68) {
        drop.kind = water;
        drop.radius *= 0.7;
      }
      if (drop.kind === water) {
        const run = cabin
          ? smooth((drop.radius - 0.004) * 144) * smooth((drop.age - 0.14) * 2.4)
          : smooth((drop.radius - 0.01) * 78) * smooth(drop.age - 0.45);
        const drive = reduced ? 0 : 0.17 * speed + Math.max(0, camera.acceleration) * 0.6;
        drop.du = (drop.u - 0.5) * drive - camera.turn * 0.035 * run;
        drop.dv = (drop.v - 0.5) * drive - run * (cabin ? 0.34 : 0.19) - 0.003;
      }
      drop.u += dt * drop.du;
      drop.v += dt * drop.dv;
    }
    if (cabin && amount && !reduced) wipe(dt);
    drops = drops.filter(
      (d) => d.age < d.life && d.fade > 0 && d.v > -d.radius && d.v < 1 + d.radius && d.u > 0 && d.u < 1,
    );
    // Combine overlapping beads by area, capping the size of the resulting drop.
    for (let i = 0; i < drops.length; i++) {
      const a = drops[i];
      if (a.kind !== water) continue;
      for (let j = drops.length - 1; j > i; j--) {
        const b = drops[j];
        if (b.kind !== water || a.source !== b.source) continue;
        if (((a.u - b.u) * aspect) ** 2 + (a.v - b.v) ** 2 > (a.radius + b.radius) ** 2) continue;
        const ratio = b.radius ** 2 / (a.radius ** 2 + b.radius ** 2);
        a.u += (b.u - a.u) * ratio;
        a.v += (b.v - a.v) * ratio;
        a.radius = Math.min(0.032, Math.hypot(a.radius, b.radius));
        drops.splice(j, 1);
      }
    }
  }

  function render(dt, view) {
    if (camera.shooting && cabin) return false;
    const driver = camera.mode === 3;
    if (cabin !== driver) {
      cabin = driver;
      clear();
    }
    if (cabin && (art.options.reducedMotion || !weather.profile.lensDroplets)) parkWipers();
    if (dt > 0) update(dt);
    if (!drops.length || !weather.profile.lensDroplets) return false;
    let index = 0;
    for (const d of drops) {
      const life = d.age / d.life;
      const opacity = d.alpha * d.fade * smooth(d.age / 0.21) * (1 - smooth((life - 0.66) / 0.34));
      data[index++] = d.u;
      data[index++] = d.v;
      data[index++] = d.radius;
      data[index++] = d.kind;
      data[index++] = opacity * clamp(weather.profile.lensDroplets);
      data[index++] = d.seed;
      data[index++] = life;
      data[index++] = d.dv;
    }
    target.begin();
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.useProgram(program);
    gl.uniform1i(cabinLocation, cabin);
    if (cabin) projectGlass(view);
    gl.uniform1f(aspectLocation, aspect);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, index);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops.length);
    target.end();
    return true;
  }
  return { resize, render, blade, clear };
}

function createLensProgram(prog) {
  return prog(
    `
    layout(location=0) in vec4 shape;
    layout(location=1) in vec4 life;
    uniform float aspect;
    uniform bool cabin;
    uniform mat3 pane;
    out vec2 local;
    flat out vec4 detail;
    flat out float kind;
    void main() {
      local = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
      vec2 center=shape.xy*2.-1.;
      vec2 size = 2.*shape.z * vec2(1./aspect, 1.+min(.53,abs(life.w)*2.));
      if(cabin){
        vec3 clip=pane*vec3((shape.x-.5)*(1.64-.27*shape.y),shape.y,1.);
        center=clip.xy/max(.1,clip.z);
        size*=clamp(.65/max(.1,clip.z),.43,1.51);
        if(clip.z<.15 || shape.y<.29 || shape.y>.93) size=vec2(0.);
      }
      if(shape.w==1.)local.y+=(local.y-sign(life.w))*min(2.,abs(life.w)*6.);
      gl_Position = vec4(center + local*size,0.,1.);
      detail = life;
      kind = shape.w;
    }`,
    `
    in vec2 local;
    flat in vec4 detail;
    flat in float kind;
    out vec4 field;
    void main() {
      vec2 p = local;
      float angle = atan(p.y,p.x) + detail.y * 6.;
      float r = length(p);
      float noise = sin(3.*angle) + .4*cos(7.*angle+detail.y);
      float edge = r + noise*(kind==1.?.047:.093)*r;
      float a = 1.-smoothstep(.77, .98, edge);
      if(kind==1. && p.y*detail.w<0.) {
        float tail=abs(p.y)/(1.+min(4.,abs(detail.w)*12.));
        float groove=p.x+.09*sin(detail.y*17.+p.y*1.8);
        float trace=(1.-smoothstep(.03,.24,abs(groove)))*(1.-smoothstep(.08,.98,tail));
        a=max(a,trace*.62);
        if(r>.93)p=vec2(clamp(groove*3.,-.8,.8),.31);
      }
      if(kind==3.) {
        float arms = 1.-smoothstep(.06,.19,abs(sin(3.*angle))*r);
        float melt = smoothstep(.34,.7,detail.z);
        a *= mix(arms+max(0.,.28-r),.55,melt);
      }
      if(kind==4.) a *= .33*(1.-smoothstep(.0,.91,r));
      if(kind==5.) a *= .35;
      if(a<.01) discard;
      field = vec4(.5+.5*p, kind/8., a*detail.x);
    }`,
  );
}
