'use strict';

// Material IDs are also used by the optics shader. The lens holds only local
// surface detail. Refraction samples the live scene in the normal post pass.
function createLensSurface({ weather, camera, art, session }, gl, program) {
  const { rnd, smooth, clamp } = GameMath;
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
  let aspect;
  let drops = [];
  let wait = 0;

  function resize(w, h) {
    aspect = w / h;
    const height = Math.min(800, h);
    target.resize(height * aspect, height);
  }

  function spawn(kind, side = 0) {
    if (drops.length >= capacity) {
      if (kind !== blood) return;
      drops.shift();
    }
    let u = rnd(),
      v = rnd();
    const seed = rnd();
    const edge = kind !== water || seed > 0.6;
    if (edge) u = (side || (u > 0.5 ? 1 : -1)) > 0 ? 0.81 + 0.19 * rnd() : rnd() * 0.19;
    else if (Math.abs(u - 0.5) < 0.24 && Math.abs(v - 0.5) < 0.23) v = 0.76 + rnd() * 0.24;
    let radius = 0.003 + seed ** 3 * 0.019;
    if (kind === water) radius = .0035 + .029 * seed**2.4;
    if (kind === blood) radius = .006 + .043 * seed**2;
    if (kind === condensation) radius = 0.07 + 0.12 * seed;
    if (kind === snow) radius = 0.009 + 0.012 * seed;
    if (kind === dust) radius = 0.003 + 0.005 * seed;
    const life = kind === snow ? 2 + rnd() * 2 : 3.2 + rnd() * 5;
    drops.push({
      kind,
      u,
      v,
      radius,
      seed,
      life,
      age: 0,
      alpha: kind===blood ? .98 : .57 + .41*rnd(),
      du: (rnd() - 0.5) * 0.001,
      dv: -rnd() * 0.002,
      fade: 1,
      source: kind === mud || kind === blood ? -1 : (art.preview?.region ?? weather.region),
    });
  }

  function update(dt) {
    const { profile, rain, snow: flakes, mono, summer } = weather;
    const amount = profile.lensDroplets;
    const speed = camera.speed;
    const reduced = art.options.reducedMotion;
    const region = art.preview?.region ?? weather.region;
    for (const event of session.events) {
      if (event.type !== 'impact' || event.impulse < 5) continue;
      const kind = art.options.blood ? blood : mud;
      const edge = -Math.sign(event.side) || (rnd() > 0.5 ? 1 : -1);
      for (let i = 0; i < Math.min(20,5+event.impulse*.7); i++) spawn(kind, i%4?edge:-edge);
    }
    const rainRate = rain * (4.7 + speed * 3.2);
    const snowRate = flakes * (3 + speed * 4);
    const rate = (rainRate + snowRate + (mono * weather.gust + summer * 0.24) * 2) * amount;
    wait -= dt * rate;
    if (rate > 0 && wait <= 0) {
      wait = 0.19 + rnd() * 1.4;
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
        const run = smooth((drop.radius - .022)*94)*smooth(drop.age-2.1);
        const drive = reduced ? 0 : 0.009 * speed + Math.max(0, camera.acceleration) * .032;
        drop.du = (drop.u - 0.5) * drive - camera.turn * 0.035 * run;
        drop.dv = (drop.v - 0.5) * drive - run * .041 - .00016;
      }
      drop.u += dt * drop.du;
      drop.v += dt * drop.dv;
    }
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

  function render(dt) {
    if (dt > 0) update(dt);
    if (!drops.length) return false;
    let index = 0;
    for (const d of drops) {
      const life = d.age / d.life;
      const opacity = d.alpha * d.fade * smooth(d.age / 0.21) * (1 - smooth((life - 0.66) / 0.34));
      data[index++] = d.u;
      data[index++] = d.v;
      data[index++] = d.radius;
      data[index++] = d.kind;
      data[index++] = opacity * (d.kind===blood ? 1 : clamp(weather.profile.lensDroplets));
      data[index++] = d.seed;
      data[index++] = life;
      data[index++] = d.dv;
    }
    target.begin();
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.useProgram(program);
    gl.uniform1f(aspectLocation, aspect);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, index);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops.length);
    target.end();
    return true;
  }
  return {
    resize,
    render,
    clear() {
      drops = [];
      wait = 0;
    },
  };
}

function createLensProgram(prog) {
  return prog(
    `
    layout(location=0) in vec4 shape;
    layout(location=1) in vec4 life;
    uniform float aspect;
    out vec2 local;
    flat out vec4 detail;
    flat out float kind;
    void main() {
      local = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
      vec2 size = shape.z * vec2(1./aspect, 1.+min(.75,abs(life.w)*3.));
      gl_Position = vec4((shape.xy + local*size)*2.-1.,0.,1.);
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
