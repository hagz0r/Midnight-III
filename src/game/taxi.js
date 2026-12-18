'use strict';

function createFares({ trip, session, taxi, career, bonus, sunrise }, audio) {
  const { playFX, words } = audio;
  const { rnd, clamp } = GameMath;
  const { warp, delta, avenue, span, districtNo, bridgeAxis, arch, localZ, snapRoad, fork } = Roads;
  const { cos, abs, sin, max, min, hypot, round, sign } = Math;
  const stories = Dispatch.chapters.map(({ opening }) => ({ text: opening }));
  let passenger, destination, stats, route;
  let quietTill = 0;
  let waitTime = 0;
  let hailed = false;
  let passed = null;

  function door() {
    playFX('door', 0.48, 1.07 + rnd() * 0.11, 0, 0.49, 0.42, 2750);
    playFX('metal', 0.094, 1.75, 0.037, 0.119, 0.39, 4700);
  }

  function resetApproach() {
    passed = route = null;
    waitTime = 0;
    hailed = false;
  }

  function restHail(delay = 0) {
    resetApproach();
    trip.target = trip.receipt = trip.order = null;
    trip.guest = -1;
    trip.fare = 0;
    trip.stopName = localize('Пассажир', 'Passenger');
    quietTill = session.time + delay;
  }

  function resetJob() {
    trip.riding = false;
    trip.boarding = trip.leaving = trip.doorOpen = 0;
    trip.subtitleTime = 0;
    trip.subtitle = '';
    restHail();
  }

  function duty() {
    if (session.race || session.practice || session.rewinding || sunrise?.active) return;
    if (trip.riding || trip.boarding || trip.leaving) {
      words(localize('Сначала довези пассажира', 'Drop off your passenger first'), 2, false);
      return;
    }
    trip.onDuty = !trip.onDuty;
    restHail();
    words(trip.onDuty ? localize('На линии', 'On duty') : localize('Свободная поездка', 'Free drive'), 1.6, false);
  }

  // Convert the warped north-south roads into a regular grid for dispatch and routing.
  function street(x, z, yaw) {
    let vertical = abs(delta(x)) < abs(delta(z));
    if (yaw !== undefined && abs(delta(x)) < 17 && abs(delta(z)) < 17) {
      vertical = abs(cos(yaw)) > Math.SQRT1_2;
    }
    const axis = snapRoad(vertical ? x : z);
    return {
      vertical,
      axis,
      along: vertical ? z : x,
      dir: yaw === undefined ? 0 : sign(vertical ? cos(yaw) : sin(yaw)) || 1,
      point: (along, side = 0) => vertical ? [axis + side, along] : [along, axis - side],
    };
  }

  function world([x, z]) {
    return [x + warp(z), z];
  }

  function curb(line, along, side) {
    return world(line.point(along, side * (8.12 + avenue(line.axis / 128))));
  }

  function onBridge([x, z]) {
    return bridgeAxis(x, z) !== null && arch(localZ(z)) > 0;
  }

  function district([x, z]) {
    return districtNo(round((x - warp(z)) / span), round(z / span));
  }

  function destinationFor(line, pickup) {
    if (sunrise?.active) return sunrise.destination(line, pickup);
    const [x, z] = pickup;
    const u = x - warp(z);
    const a = line.vertical ? z : u;
    if (career.episode === 0 && district(pickup) === 0) {
      const straight = curb(line, a + 384 * line.dir, line.dir);
      if (district(straight) === 0) return straight;
    }
    if (career.episode === Dispatch.chapters.length) {
      // Move repeat fares around the current city, alternating cross streets and distances.
      const turn = snapRoad(a) + line.dir * 128 * (3 + career.rides % 5);
      const side = career.rides % 2 ? 1 : -1;
      const travel = side * (128 * (2 + career.rides % 3) + 38);
      const across = street(...line.point(turn, travel));
      const stop = curb(across, across.along, sign(travel) * (line.vertical ? 1 : -1));
      return onBridge(stop) ? curb(line, a + 1280 * line.dir, line.dir) : stop;
    }

    // The world repeats. Select the nearest copy of the authored stop, including
    // when the driver has travelled to a different district from the pause menu.
    const [blockX, blockZ] = passenger.block || [2, 0];
    const column = round(u / span);
    const row = round(z / span);
    let closest = Infinity;
    let best;
    for (let i = column - 2; i <= column + 2; i++) {
      for (let j = row - 4; j <= row + 4; j++) {
        if (districtNo(i, j) !== career.episode) continue;
        const targetX = i * span + blockX * 128;
        let targetZ = j * span + blockZ * 128 + 38;
        if (abs(targetX - u) + abs(targetZ - z) < 360) targetZ += blockZ > 0 ? -768 : 768;
        const cost = abs(targetX - u) + abs(targetZ - z);
        if (cost < closest) {
          closest = cost;
          best = curb(street(targetX, targetZ), targetZ, sign(targetZ - z) || 1);
        }
      }
    }
    return best;
  }

  function newHail() {
    const line = street(taxi.x - warp(taxi.z), taxi.z, taxi.yaw);
    const lead = max(88, abs(taxi.speed) * 4.1);
    let along = line.along + line.dir * lead;
    if (abs(delta(along)) < 28) along = snapRoad(along) + line.dir * 36;
    const target = curb(line, along, line.dir);
    if (onBridge(target)) {
      quietTill = session.time + 0.5;
      return;
    }
    passenger = sunrise?.active ? sunrise.request() : Dispatch.request(career);
    destination = destinationFor(line, target);
    const meters = abs(target[0] - destination[0]) + abs(target[1] - destination[1]);
    trip.order = Dispatch.quote(sunrise?.active ? sunrise : career, passenger, district(destination), meters);
    trip.guest = passenger.guest;
    trip.target = target;
    trip.stopName = passenger.name;
    resetApproach();
  }

  function board() {
    door();
    resetApproach();
    trip.target = destination;
    trip.stopName = passenger.stop + ' · ' + Districts.names[trip.order.region];
    trip.seatAt = session.time;
    trip.sayAt = 0.8;
    trip.riding = true;
    trip.fare = Dispatch.payout(trip.order);
    stats = {
      seconds: 0, distance: 0, crashes: 0, lastCrash: -Infinity,
      pace: 0, peak: 0, startDrift: bonus.driftPoints, spoken: false,
    };
  }

  function say(text) {
    stories[trip.guest].text = text;
    trip.sayAt = session.time - trip.seatAt;
    words(text, max(4.5, text.length * 0.082));
  }

  function choose(choice) {
    const order = trip.order;
    if (session.rewinding || !trip.riding || !order.question || order.choice !== null) return false;
    if (choice !== 0 && choice !== 1) return false;
    order.choice = choice;
    session.events.push({ type: 'choice', choice });
    say(passenger.replies[choice]);
    return true;
  }

  function rewind() {
    resetApproach();
    if (trip.riding && session.time - stats.lastCrash <= 1.5) {
      stats.crashes--;
      stats.lastCrash = -Infinity;
      Dispatch.update(trip.order, stats);
      trip.fare = Dispatch.payout(trip.order);
    }
  }

  function followUp(order) {
    if (!passenger.memory || order.choice === null || session.rewinding || trip.subtitle) return;
    const [x, z] = trip.target;
    const distance = hypot(taxi.x - x, taxi.z - z);
    if (!stats.arriving && distance < 265 && distance > 105) {
      stats.arriving = true;
      say(passenger.arrival);
    } else if (!stats.arriving && !stats.remembered && stats.seconds >= 28 && distance > 480) {
      stats.remembered = true;
      say(passenger.memory[career.choices[order.episode - 1]]);
    }
  }

  function ride(dt) {
    const order = trip.order;
    stats.seconds = session.time - trip.seatAt;
    if (!session.rewinding) {
      const speed = abs(taxi.speed) * 3.6;
      stats.distance += abs(taxi.speed) * dt;
      if (speed >= 35 && speed <= 80) stats.pace = min(12, stats.pace + dt);
      stats.peak = max(stats.peak, round(speed));
      stats.drift = bonus.driftPoints - stats.startDrift;
      stats.boosted ||= taxi.boost > 0.1;
      stats.flow ||= bonus.flowTime > 0;
      for (const event of session.events) {
        if (event.type === 'landing' && event.clean) stats.landed = true;
        if (event.type === 'impact' && event.impulse >= 5) {
          stats.crashes++;
          stats.lastCrash = session.time;
        }
      }
    }
    Dispatch.update(order, stats);
    trip.fare = Dispatch.payout(order);
    if (!stats.spoken && stats.seconds >= trip.sayAt) {
      stats.spoken = true;
      say(passenger.opening);
    } else if (passenger.question && !order.question && stats.seconds >= 6 && session.time >= trip.subtitleTime) {
      order.question = passenger.question;
    } else followUp(order);
  }

  function finish() {
    const order = trip.order;
    const tip = trip.fare - order.base;
    order.completed = tip > 0;
    order.failed = !order.completed;
    order.choice ??= 0;
    trip.receipt = {
      episode: order.episode,
      title: order.title,
      name: order.name,
      guest: order.guest,
      region: order.region,
      base: order.base,
      tip,
      amount: trip.fare,
      choice: order.choice,
      clean: stats.crashes === 0,
      distance: round(stats.distance),
      seconds: round(stats.seconds),
    };
    trip.leaving = 4;
    trip.exitPt = [taxi.x + cos(taxi.yaw) * 1.66, taxi.z - sin(taxi.yaw) * 1.66];
    trip.target = null;
    trip.earned += trip.fare;
    trip.rides++;
    trip.riding = false;
    trip.subtitleTime = 0;
    trip.stopName = localize('Поездка завершена', 'Ride complete');
    session.events.push({ type: 'fare', amount: trip.fare });
    if (sunrise?.active) sunrise.settle(trip.receipt);
    else career.settle(trip.receipt);
    door();
  }

  function jobs(dt) {
    if (trip.subtitleTime <= session.time) trip.subtitle = '';
    if (!trip.onDuty || session.race || session.practice) {
      if (trip.order && !trip.riding) restHail();
      return;
    }
    if (trip.leaving > 0) {
      trip.leaving = max(0, trip.leaving - dt);
      trip.doorOpen = clamp(min(4 - trip.leaving, trip.leaving - 3.03) * 4.5);
      if (trip.leaving <= 3.05 && trip.leaving + dt > 3.05) door();
      if (!trip.leaving) restHail();
      return;
    }
    if (trip.boarding > 0) {
      trip.boarding = max(0, trip.boarding - dt);
      trip.doorOpen = clamp(min(1.47 - trip.boarding, trip.boarding) * 4.15);
      if (!trip.boarding) board();
      return;
    }
    if (trip.riding) ride(dt);
    if (session.rewinding) return;
    if (!trip.riding && taxi.viaduct !== null) {
      if (trip.target) restHail();
      return;
    }
    if (!trip.target) {
      if (session.time >= quietTill && !taxi.airHeight) newHail();
      return;
    }
    const [x, z] = trip.target;
    const distance = hypot(x - taxi.x, z - taxi.z);
    if (distance < 24 && taxi.speed > 2 && !taxi.airHeight && taxi.viaduct === null) {
      const line = street(x - warp(z), z);
      passed = {
        dir: sign(line.vertical ? cos(taxi.yaw) : sin(taxi.yaw)),
        range: min(94, max(passed?.range || 44, taxi.speed ** 2 / 32 + taxi.speed * 0.8)),
        until: session.time + 6,
      };
    }
    if (!trip.riding) {
      if (distance < 30 && !hailed) {
        hailed = true;
        if (session.hails) words(localize('Такси!', 'Taxi!'), 1.5);
      }
      if (distance > 212 || (hailed && distance > 85 && !canStop())) {
        restHail(1.5);
        return;
      }
    }
    waitTime = canStop() && abs(taxi.speed) < 2.4 ? waitTime + dt : 0;
    if (waitTime <= 0.23) return;
    VehiclePhysics.stop(taxi);
    waitTime = 0;
    if (trip.riding) finish();
    else {
      // For a late stop, let the waiting passenger walk up from the same curb.
      if (distance > 9) {
        const line = street(x - warp(z), z);
        trip.target = line.vertical ? world([x - warp(z), taxi.z]) : [taxi.x, z];
      }
      trip.boarding = 1.47;
      trip.subtitleTime = 0;
    }
  }

  function canStop() {
    if (!trip.target || taxi.viaduct !== null || taxi.airHeight > 0 || session.rewinding) return false;
    const [x, z] = trip.target;
    const line = street(x - warp(z), z);
    const a = taxi.x - warp(taxi.z);
    const along = (line.vertical ? taxi.z : a) - line.along;
    const across = abs((line.vertical ? a : taxi.z) - line.axis);
    if (across > 10 + avenue(line.axis / 128)) return false;
    if (abs(along) < (session.arcade ? 20 : 15)) return true;
    return !!passed && session.time < passed.until && along * passed.dir >= 0 && abs(along) < passed.range;
  }

  // Streets meet once per block. Try the two possible elbows between a pair
  // of crossings and keep the shortest drive without a U-turn or a turn on a deck.
  function plan(from, to) {
    const start = from.point(from.along);
    const end = to.point(to.along);
    const sameStreet = from.vertical === to.vertical && from.axis === to.axis;
    const onDeck = taxi.viaduct !== null;
    if (sameStreet && (!onDeck || (to.along - from.along) * from.dir > 0)) return [start, end];
    const first = onDeck
      ? from.along - localZ(from.along) + (from.dir > 0 ? 768 : 0)
      : from.dir * Math.ceil((from.dir * from.along - 9) / 128) * 128;
    if (sameStreet) {
      // On the wrong carriageway, leave the deck before turning back.
      const last = snapRoad(to.along - from.dir * 80);
      const offset = (taxi.branch || from.dir) * 128;
      return [start, from.point(first), from.point(first, offset), to.point(last, offset), to.point(last), end];
    }
    const last = snapRoad(to.along);
    let best;
    let score = Infinity;
    function consider(points) {
      const path = [start];
      let cost = 0;
      for (const point of points) {
        const [x, z] = point;
        const [a, b] = path.at(-1);
        const distance = abs(x - a) + abs(z - b);
        if (distance < 0.001) continue;
        if (cost + distance >= score) return;
        if (path.length > 1) {
          const [u, v] = path.at(-2);
          if (x === u || z === v) {
            if ((a - u) * (x - a) + (b - v) * (z - b) < 0) return;
            path.pop();
          } else {
            if (onBridge(world([a, b]))) return;
            cost += 65;
          }
        }
        path.push(point);
        cost += distance;
      }
      // Leave space after the last turn to spot the marker and brake.
      const [x, z] = path.at(-2);
      if (abs(end[0] - x) + abs(end[1] - z) < 110) cost += 75;
      if (cost < score) {
        best = path;
        score = cost;
      }
    }
    // Seven crossings are enough to clear even the entire Kowloon viaduct.
    for (let i = 0; i <= 7; i++) {
      const entry = from.point(first + i * from.dir * 128);
      for (let j = -2; j <= 2; j++) {
        const exit = to.point(last + j * 128);
        consider([entry, [entry[0], exit[1]], exit, end]);
        consider([entry, [exit[0], entry[1]], exit, end]);
      }
    }
    return best;
  }

  function pathTo() {
    if (!trip.target || !trip.onDuty || session.race || session.practice) return [];
    const a = taxi.viaduct ?? taxi.x - warp(taxi.z);
    const b = taxi.z;
    const target = [trip.target[0] - warp(trip.target[1]), trip.target[1]];
    if (canStop()) return [[a, b], target];
    let nearest = Infinity;
    let start, next;
    if (route) {
      for (let i = 1; i < route.length; i++) {
        const [x, z] = route[i - 1];
        const [u, v] = route[i];
        const p = clamp(a, min(x, u), max(x, u));
        const q = clamp(b, min(z, v), max(z, v));
        const distance = hypot(a - p, b - q);
        if (distance < nearest) {
          nearest = distance;
          start = [p, q];
          next = i;
        }
      }
    }
    // Keep turns fixed while approaching. Only plan anew after missing the road.
    if (nearest > 19) {
      const yaw = taxi.viaduct === null ? taxi.yaw : cos(taxi.yaw) < 0 ? Math.PI : 0;
      route = plan(street(a, b, yaw), street(...target));
      start = route[0];
      next = 1;
    }
    const points = [start];
    for (let i = next; i < route.length; i++) {
      const [x, z] = points.at(-1);
      const [u, v] = route[i];
      if (x === u && x % span === 0 && z !== v) {
        const dir = sign(v - z);
        const lane = taxi.branch || sign(taxi.x - warp(taxi.z) - x) || dir;
        const first = Math.round(min(z, v) / span);
        const last = Math.round(max(z, v) / span);
        for (let row = dir > 0 ? first : last; row >= first && row <= last; row += dir) {
          if (districtNo(x / span, row) !== 2) continue;
          const beginning = row * span + 202;
          const ending = row * span + 566;
          const entry = dir > 0 ? max(beginning, z) : min(ending, z);
          const exit = dir > 0 ? min(ending, v) : max(beginning, v);
          if (dir * (exit - entry) <= 0) continue;
          if (entry === z && taxi.viaduct !== null) points.pop();
          for (let p = entry; dir * (exit - p) > 0; p += dir * 12) {
            points.push([x + lane * fork(localZ(p)), p]);
          }
          points.push([x, exit]);
        }
      }
      points.push(route[i]);
    }
    points.push(target);
    return points;
  }

  return { duty, jobs, canStop, restHail, resetJob, pathTo, stories, choose, rewind };
}
