'use strict';

function createActorRenderer(
  state,
  gl,
  programs,
  models,
  geometry,
  cityTiles,
) {
  const { session, taxi, weather, trafficState, trip, camera, career } = state;
  const { pole, box, mesh } = geometry;
  const { jade } = Materials;
  const { near } = cityTiles;
  const { mod, smooth, sq, lerp } = GameMath;
  const { PI, cos, hypot, abs, sin, min, max } = Math;
  const { warp, avenue } = Roads;
  const { loc, solid } = programs;
  const { fleet, passengerMesh, carmesh, doorPanel } = models;
  const tracks = createTireTracks(gl, geometry);
  const drawStreet = createStreetRenderer(state, geometry, models, avoidTaxi);
  const mechBank = new Map();
  function mechPose(lift, style) {
    let key = style * 40 + lift;
    if (mechBank.has(key)) return mechBank.get(key);
    let u = lift / 16,
      ivory = [0.948, 0.81, 0.64],
      scarlet = [0.945, 0.067, 0.02],
      color = style ? ivory : scarlet,
      carbon = [0.064, 0.052, 0.133],
      orange = [1, 0.38, 0.039],
      core = 4.95 - 0.94 * u;
    function link(a, b, w, d, c = color) {
      pole(a, b, w, c, 25, d, 6);
    }
    link([0, core - 0.38, 0], [0, core + 0.9, 0], 1.01, 0.54, carbon);
    link([0, core + 0.65, 0], [0, core + 2.65, 0], 0.57, 1.82, color);
    link([0, core + 2.65, 0], [0, core + 3.22, 0], 1.86, 0.76, scarlet);
    link([0, core + 3.12, -0.18], [0, core + 4, -0.59], 0.49, 0.67, scarlet);
    link([0, core + 4, -0.59], [0, core + 4.53, -0.48], 0.665, 0.08, color);
    box(0, core + 3.86, -1.166, 0.86, 0.12, 0.14, jade, 4);
    for (let m of [-1, 1]) {
      let knee = [m * 1.24, core - 2.02 + u * (1.21 + m * 0.87), u * m * 1.85 - 0.66],
        heel = [m * 1.39, 0.27 + (2.23 + m) * u, 1.51 * u + m * u + 0.1];
      link([m * 0.6, core, 0], knee, 0.7, 0.47);
      link(knee, heel, 0.53, 0.27, carbon);
      box(heel[0], heel[1], heel[2] - 0.34, 0.75, 0.54, 1.44, color, 25);
      let sh = [1.82 * m, core + 2.69, 0],
        el = [m * (2.17 + 1.29 * u), core + 0.76 + 1.47 * u, -m * u],
        hand = [m * (2.31 + 2.1 * u), core - 1.38 + 2.28 * u, -m * u * 2 - 0.45];
      link(sh, [m * 2.48, core + (style ? 3.22 : 5.92), 0.38], 0.94, 0.089);
      link(sh, el, 0.58, 0.32, carbon);
      link(el, hand, 0.57, 0.29);
      link(el, [el[0], el[1] + 0.61, el[2]], 0.64, 0.43, orange);
      box(...hand, 0.62, 0.78, 0.72, carbon, 25);
      link([0, core + 1.59, -1], [m * 1.61, core + 2.66, -0.44], 0.25, 0.32, style ? scarlet : orange);
    }
    let result = mesh();
    mechBank.set(key, result);
    return result;
  }
  function skylineRobots(pose) {
    for (let t of near) {
      if (t.D !== 6) continue;
      let style = mod(Math.round(t.Z / 128) + Math.round(t.X / 128), 2),
        b = t.Z + 31.98;
      let phase = ((session.time + style * 3.9 + t.X / 64) * PI) / 5.7,
        u = cos(phase),
        lift = 1 - u * u;
      let a = t.X + warp(b) + u * (16.75 + avenue(Math.round(t.X / 128)));
      if (hypot(a - taxi.x, b - taxi.z) > 146) continue;
      pose(
        mechPose(Math.round(lift * 16), style),
        a,
        b,
        Math.sin(phase) * 0.76,
        0,
        7.38 + lift * (style ? 9 : 5),
        0,
      );
    }
  }

  function avoidTaxi(a, b) {
    if (taxi.elevation > 1 || abs(taxi.x - a) > 13 || abs(taxi.z - b) > 13) return [a, b];
    let i = cos(taxi.yaw),
      j = sin(taxi.yaw),
      side = (a - taxi.x) * i - (b - taxi.z) * j,
      f = (a - taxi.x) * j + (b - taxi.z) * i;
    let k = smooth((4.7 + min(7, abs(taxi.speed) * 0.25) - abs(f)) / 2.1);
    let step = (side < 0 ? -1 : 1) * k * max(0, 1.84 - abs(side));
    return [a + i * step, b - j * step];
  }
  function drawActors(rear, inView) {
    function orient(frame) {
      const renderAxis = ([x, z, y]) => [x, y, z];
      gl.uniformMatrix3fv(loc(solid, 'chassis'), false, [
        ...renderAxis(frame.right),
        ...renderAxis(frame.up),
        ...renderAxis(frame.forward),
      ]);
    }
    function pose(obj, a, b, r, v = 0, h = 0, p = 0, opacity = 1) {
      if (!rear && obj.shadow && h < 0.5 && sq(a - taxi.x) + sq(b - taxi.z) < sq(52)) {
        const [width, length, strength] = obj.shadow;
        trafficState.flow.push([a, max(h, 0) + 0.025, b, strength * opacity, cos(r), sin(r), width, length, 11]);
      }
      if (obj.shadow && !inView(a, h + 1, b, obj.shadow[1] + 0.8)) return;
      gl.uniform2f(loc(solid, 'poseFX'), v === 1 ? h + taxi.spring : h, p);
      gl.uniform4f(loc(solid, 'body'), a, b, sin(r), cos(r));
      gl.uniform1i(loc(solid, 'role'), v);
      obj.draw();
    }
    if (!rear && !session.paused) tracks.record(taxi, session.practice);
    gl.uniform1i(loc(solid, 'vehicle'), 1);
    if (weather.anime > 0.01) skylineRobots(pose);
    for (const [a, b, r, id, h, p, stopping, visibility = 1, lean, origin, ghost = 0] of trafficState.cars) {
      gl.uniform3f(loc(solid, 'trafficFX'), Number(!!stopping), max(1 - visibility, 0.63 * ghost), ghost);
      if (origin != null) {
        orient(VehicleBody.axes({ yaw: r, pitchCar: p, lean }));
        pose(fleet[id], a, b, r, 3, h, origin, visibility * (1 - ghost));
      } else pose(fleet[id], a, b, r, 0, h, p, visibility * (1 - ghost));
    }
    gl.uniform3f(loc(solid, 'trafficFX'), 0, 0, 0);
    for (let T of near) {
      for (const [x, z, r, id, h = 0] of T.parked ?? []) {
        if (sq(x - taxi.x) + sq(z - taxi.z) < sq(90)) pose(fleet[id], x, z, r, 0, h);
      }
      drawStreet(T, pose, orient);
      if (!rear) {
        for (const { x, z, horizontal, side, i, j } of T.actors) {
          const facing = horizontal ? x - taxi.x : z - taxi.z;
          const across = horizontal ? z - taxi.z : x - taxi.x;
          if (side * facing < abs(across) * 0.8) continue;
          const green = greenSignal(trafficState.signalTime ?? session.time, i, j, horizontal, trafficState.firstRide);
          const tint = green ? [0.053, 1.33, 0.717] : [1.71, 0.064, 0.009];
          const y = green ? 5.994 : 6.896;
          trafficState.flow.push([x, y, z, ...tint, 0.244, 0.244, 0], [x, y, z, ...tint, 0.943, 0.943, 1]);
        }
      }
    }
    if (trip.target && !trip.riding && trip.onDuty) {
      let [a, b] = avoidTaxi(...trip.target);
      if (trip.boarding) {
        let u = 1 - trip.boarding / 1.47;
        const seat = taxi.handling.rearSeat;
        const door = VehicleBody.attachment(
          taxi,
          VehicleBody.axes(taxi),
          taxi.handling.width / 2,
          seat[1],
          seat[2],
        );
        a = lerp(a, door[0], u);
        b = lerp(b, door[2], u);
      }
      if (hypot(a - taxi.x, b - taxi.z) < 105) {
        const curb = weather.region === 4 ? 0.24 : 0.131;
        pose(
          passengerMesh(trip.guest, !trip.boarding),
          a,
          b,
          Math.atan2(taxi.x - a, taxi.z - b),
          2,
          curb * (trip.boarding ? trip.boarding / 1.47 : 1),
        );
      }
    }
    if (trip.leaving > 0)
      pose(
        passengerMesh(trip.guest, false),
        ...avoidTaxi(trip.exitPt[0], trip.exitPt[1] + (4 - trip.leaving) * 1.12),
        0,
      );
    if (rear) return;
    const spec = taxi.handling;
    const [paint, stripe] = Materials.liveries[camera.previewPaint ?? career?.paint] || Materials.liveries[0];
    gl.uniform3fv(loc(solid, 'cabPaint'), paint);
    gl.uniform3fv(loc(solid, 'cabStripe'), stripe);
    gl.uniform4fv(loc(solid, 'dents'), taxi.dents);
    const frame = VehicleBody.axes(taxi);
    orient(frame);
    gl.uniform4f(loc(solid, 'axle'), spec.halfTrack, spec.frontAxle, spec.originHeight, spec.rearAxle);
    gl.uniform1f(loc(solid, 'tireRadius'), spec.wheelRadius);
    gl.uniform4fv(
      loc(solid, 'wheelRotation'),
      taxi.wheels.map((wheel) => wheel.rotation),
    );
    gl.uniform3fv(loc(solid, 'steeringHub'), models.steeringHub);
    if (camera.mode === 3 && !camera.shooting) {
      const [x, y] = models.gaugeCenter;
      gl.uniform4f(loc(solid, 'dials'), x - models.gaugeSpacing, x + models.gaugeSpacing, y, taxi.engineRPM / 7000);
      gl.uniform1i(loc(solid, 'fareCents'), Math.round(trip.fare * 100));
    }
    gl.uniform1f(loc(solid, 'wheelAngle'), taxi.steerAngle);
    gl.uniform4fv(
      loc(solid, 'wheelTravel'),
      taxi.wheels.map((wheel) => spec.lineEnd + wheel.compression * spec.springTravel),
    );
    pose(
      camera.mode === 3 && !camera.shooting ? models.cockpit : carmesh,
      taxi.x,
      taxi.z,
      taxi.yaw,
      1,
      taxi.elevation,
      taxi.pitchCar,
    );
    if (trip.doorOpen > 0) {
      const hinge = VehicleBody.attachment(taxi, frame, spec.halfTrack + spec.tireHalfWidth, -0.19, 0);
      pose(
        doorPanel,
        hinge[0],
        hinge[2],
        taxi.yaw - trip.doorOpen * 1.08,
        0,
        hinge[1] - spec.originHeight,
        taxi.pitchCar,
      );
    }
  }
  return { drawActors, drawTracks: tracks.draw };
}
