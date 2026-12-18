'use strict';

function drawPracticeMap(g, park, taxi, mini) {
  const { halfSize, radius, z } = park;
  const size = g.canvas.width;
  const scale = (size * (mini ? 0.53 : 0.445)) / halfSize;
  g.save();
  g.clearRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  if (mini) {
    g.beginPath();
    g.arc(0, 0, size / 2 - 3, 0, GameMath.TAU);
    g.lineWidth = 3;
    g.strokeStyle = '#efd19e9c';
    g.stroke();
    g.clip();
  }
  g.fillStyle = '#10110ff0';
  g.fillRect(-size / 2, -size / 2, size, size);
  g.save();
  if (mini) g.rotate(-taxi.yaw);
  g.scale(scale, scale);
  if (mini) g.translate(-taxi.x, taxi.z - z);
  g.fillStyle = '#343435';
  g.strokeStyle = '#d7c098';
  g.lineWidth = 1.7;
  g.fillRect(-halfSize, -halfSize, halfSize * 2, halfSize * 2);
  g.strokeRect(-halfSize, -halfSize, halfSize * 2, halfSize * 2);
  for (const x of [0, -radius, radius]) {
    g.beginPath();
    g.arc(x, 0, x ? radius : halfSize * 0.72, 0, GameMath.TAU);
    g.strokeStyle = '#625f58';
    g.lineWidth = 12;
    g.stroke();
    g.strokeStyle = '#ffc465';
    g.lineWidth = 1.4;
    g.stroke();
  }
  g.fillStyle = '#fff9de';
  g.fillRect(-4, 53, 8, 2);
  g.restore();
  if (!mini) {
    g.translate(taxi.x * scale, (z - taxi.z) * scale);
    g.rotate(taxi.yaw);
    g.scale(1.7, 1.7);
  }
  g.beginPath();
  g.moveTo(0, -16);
  g.lineTo(-11, 12);
  g.lineTo(0, 8);
  g.lineTo(11, 12);
  g.closePath();
  g.lineWidth = 4;
  g.strokeStyle = '#15120a';
  g.stroke();
  g.fillStyle = '#fff9de';
  g.fill();
  g.restore();
}

function createAtlas({ taxi, session, trip, weather, patrol }, fares, races, togglePause) {
  const { warp, span, districtNo, dimRoad, fork } = Roads;
  const { names } = Districts;
  const { pathTo } = fares;
  const { raceLine } = races;
  const { TAU } = GameMath;
  let wideMap = true,
    mapFromPause = false;
  function cityChart() {
    const g = $('atlas').getContext('2d');
    $('zoomAtlas').hidden = Boolean(session.practice);
    $('atlasLegend').textContent = session.practice
      ? localize('Радиус кругов ', 'Circle radius ') + session.practice.radius +
        localize(' м　 ·　 U  На старт', ' m　 ·　 U  Reset')
      : wideMap
        ? localize('Север ↑　 Светлые улицы освещены лучше', 'North ↑　 Brighter streets have better lighting')
        : localize('Север ↑　 Голубые линии — проезды через парковки', 'North ↑　 Blue lines mark parking shortcuts');
    if (session.practice) {
      $('atlasInfo').textContent = localize('Дрифт-площадка', 'Drift park') + '  /  ' + names[weather.region];
      return drawPracticeMap(g, session.practice, taxi, false);
    }
    let a = taxi.x - warp(taxi.z),
      b = taxi.z,
      scale = wideMap ? 1200 / (3 * span) : 1200 / 2048;
    let A = wideMap ? Math.round(a / span) * span : a,
      B = wideMap ? Math.round(b / span) * span : b;
    let U = (m) => 600 + (m - A) * scale,
      V = (m) => 600 - (m - B) * scale;
    let i = Math.round(a / span),
      j = Math.round(b / span),
      radius = wideMap ? 25 : 9;
    g.fillStyle = '#10100e';
    g.fillRect(0, 0, 1200, 1200);
    let palette = ['#422115', '#3c3024', '#09362f', '#431e2f', '#1f303a', '#2c2d2c', '#442049', '#76502a'];
    let captions = [];
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        let D = districtNo(u, v),
          X = U(u * span),
          Y = V(v * span),
          L = span * scale;
        g.fillStyle = palette[D];
        g.fillRect(X - L / 2, Y - L / 2, L, L);
        g.strokeStyle = '#ecdfbc88';
        g.lineWidth = 2;
        g.strokeRect(X - L / 2, Y - L / 2, L, L);
        if (wideMap) captions.push([X, Y - L * 0.34, D]);
      }
    let t = Math.round(A / 128),
      h = Math.round(B / 128);
    for (let u = t - radius; u <= t + radius; u++)
      for (let v = h - radius; v <= h + radius; v++) {
        let X = U(u * 128),
          Y = V(v * 128),
          L = 64 * scale;
        const yard = !wideMap && Roads.courtyard(u, v);
        if (yard) {
          const entry = U(yard.x - (warp(yard.north) + warp(yard.south)) / 2);
          g.beginPath();
          g.moveTo(X, V(yard.z));
          g.lineTo(X + 2 * L, V(yard.z));
          g.moveTo(entry, Y);
          g.lineTo(entry, Y - 2 * L);
          g.lineWidth = 3.5;
          g.strokeStyle = '#80bada';
          g.stroke();
          g.fillStyle = '#80bada';
          g.fillRect(entry - 5, V(yard.z) - 5, 10, 10);
        }
        for (let dir of [0, 1]) {
          let dark = dimRoad(u, v, dir);
          g.beginPath();
          g.moveTo(X - dir * L, Y - (1 - dir) * L);
          g.lineTo(X + dir * L, Y + (1 - dir) * L);
          g.lineWidth = wideMap ? (dark ? 1.45 : 2.7) : 8;
          g.strokeStyle = dark ? '#d9d1bd29' : '#eecf9478';
          g.stroke();
        }
      }
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        if (districtNo(u, v) !== 2) continue;
        for (let s of [-1, 1]) {
          g.beginPath();
          for (let n = 68; n <= 700; n += 4) g.lineTo(U(u * span + s * fork(n)), V(v * span + n));
          g.lineWidth = wideMap ? 3 : 9;
          g.strokeStyle = s < 0 ? '#ee6980' : '#73ecd1';
          g.stroke();
        }
        if (!wideMap) {
          g.fillStyle = '#99ffea';
          g.font = 'bold 19px Arial';
          g.fillText(localize('Мост Коулун', 'Kowloon Bridge'), U(u * span) + 29, V(v * span + 92));
        }
      }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let [X, Y, D] of captions) {
      g.fillStyle = '#110f0be0';
      g.fillRect(X - 161, Y - 26, 322, 52);
      g.fillStyle = '#ffdfaf';
      g.font = 'bold 26px Arial';
      g.fillText(names[D].toUpperCase(), X, Y);
    }
    if (session.race) {
      g.beginPath();
      for (let { a, b } of session.race.pts) g.lineTo(U(raceLine(a, b) - warp(b)), V(b));
      g.strokeStyle = '#ff6946';
      g.lineWidth = 9;
      g.stroke();
    }
    let path = pathTo();
    if (path.length) {
      g.beginPath();
      g.moveTo(U(a), V(b));
      for (let [m, n] of path) g.lineTo(U(m), V(n));
      g.strokeStyle = trip.riding ? '#78f3cd' : '#ffbf3a';
      g.lineWidth = 7;
      g.stroke();
      g.beginPath();
      g.arc(U(trip.target[0] - warp(trip.target[1])), V(trip.target[1]), 13, 0, TAU);
      g.fillStyle = trip.riding ? '#78f3cd' : '#ffbf3a';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#fff';
      g.stroke();
    }
    if (patrol?.car) {
      const car = patrol.car;
      const px = U(car.x - warp(car.z)), py = V(car.z);
      g.fillStyle = '#ff5345';
      g.fillRect(px - 10, py - 7, 10, 14);
      g.fillStyle = '#5cafff';
      g.fillRect(px, py - 7, 10, 14);
    }
    g.save();
    g.translate(U(a), V(b));
    g.rotate(taxi.yaw);
    g.beginPath();
    g.moveTo(0, -23);
    g.lineTo(-16, 18);
    g.lineTo(0, 11);
    g.lineTo(16, 18);
    g.closePath();
    g.lineWidth = 6;
    g.strokeStyle = '#13100e';
    g.stroke();
    g.fillStyle = '#fff7dc';
    g.fill();
    g.restore();
    $('zoomAtlas').textContent = wideMap ? localize('Улицы  ＋', 'Streets  ＋') : localize('Районы  −', 'Districts  −');
    const scaleLabel = wideMap ? localize('6,53 км', '6.53 km') : localize('2,05 км', '2.05 km');
    $('atlasInfo').textContent = names[weather.region] + '   /   ' + scaleLabel;
  }
  function chart() {
    if ($('chart').hidden) {
      mapFromPause = session.paused;
      if (!session.paused) togglePause();
      $('menu').hidden = true;
      $('chart').hidden = false;
      cityChart();
    } else {
      $('chart').hidden = true;
      if (mapFromPause) $('menu').hidden = false;
      else togglePause();
    }
  }
  $('map').title = localize('Карта · Tab', 'Map · Tab');
  $('map').onclick = $('showAtlas').onclick = $('closeAtlas').onclick = chart;
  $('zoomAtlas').onclick = $('atlas').onclick = () => {
    if (session.practice) return;
    wideMap = !wideMap;
    cityChart();
  };
  return { chart };
}
