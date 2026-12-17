'use strict';

function createDashboard(
  { session, taxi, trafficState, bonus, camera, trip, weather },
  fares,
  races,
  mirrorImage,
) {
  const { localZ, warp, avenue, span, routePoint } = Roads;
  const { abs, hypot, min, max } = Math;
  const { clamp, TAU, lerp } = GameMath;
  const { pathTo, canStop } = fares;
  const { names, hours } = Districts;
  const { isNight, racerPosition, raceLine } = races;
  const dial = $('dial').getContext('2d');
  let needle=0, amount=0;
  let rides=trip.rides, photos=[];
  try {photos=JSON.parse(localStorage.getItem('night.photos')||'[]').filter(x=>Number.isInteger(x)&&x>=0&&x<28).slice(0,2)} catch {}
  function printPhotos(){
    $('souvenirs').replaceChildren(...photos.map(id=>{
      const card=document.createElement('span'), img=document.createElement('i');
      img.style.backgroundPosition=(8+182*(id%7))/11.68+'% '+[71,246,408,557][Math.floor(id/7)]/6.08+'%';
      card.append(img);
      return card;
    }));
  }
  printPhotos();
  function gauges() {
    if(trip.rides>rides && trip.cast?.length){
      photos=[...trip.cast,...photos].slice(0,2);
      try {localStorage.setItem('night.photos',JSON.stringify(photos))}catch{}
      printPhotos();
    }
    rides=trip.rides;
    const g=dial;
    needle+=(abs(taxi.speed)*3.6-needle)*.16;
    amount+=((trip.riding || trip.leaving?trip.fare:trip.earned)-amount)*.23;
    if (abs(amount-trip.fare)<.006 && trip.riding) amount=trip.fare;
    $('state').textContent='$ '+amount.toFixed(2);
    $('state').classList.toggle('busy',trip.riding);
    g.clearRect(0,0,566,440);
    function face(x,y,r,a,b,value,label){
      g.save();g.translate(x,y);
      const shade=g.createRadialGradient(0,0,1,0,0,r);
      shade.addColorStop(0,'#060609c7');shade.addColorStop(1,'#100d0a86');
      g.fillStyle=shade;g.beginPath();g.arc(0,0,r,0,TAU);g.fill();
      g.strokeStyle='#c6935b80';g.lineWidth=2;g.stroke();
      g.textAlign='center';g.textBaseline='middle';g.font='italic bold 20px Arial';
      for(let i=0;i<=12;i++){
        const t=a+b*i/12,x=Math.cos(t),y=Math.sin(t);
        g.strokeStyle=i===0||i===12?'#f43824':'#ffeac3';g.lineWidth=i%6?2:5;
        g.beginPath();g.moveTo(x*r,y*r);g.lineTo(x*(r-10),y*(r-10));g.stroke();
        if(i%6===0){g.fillStyle='#fff1ce';g.fillText((i-6)*5,x*(r-27),y*(r-27))}
      }
      g.rotate(a+b*value);g.fillStyle='#eee2cf';g.beginPath();g.moveTo(r-4,0);g.lineTo(-9,-5);g.lineTo(-9,5);g.fill();g.restore();
    }
    face(94,342,87,1.95,2.4,clamp(.5+camera.acceleration*.025));
    g.save();g.translate(351,220);
    g.fillStyle='#0907079c';g.beginPath();g.arc(0,0,181,0,TAU);g.fill();
    const start=.5*Math.PI, sweep=1.24*Math.PI;
    function arc(r,from,to,color,width) {
      g.beginPath();g.arc(0,0,r,start+sweep*from,start+sweep*to);
      g.lineWidth=width;g.strokeStyle=color;g.stroke();
    }
    arc(191,.42,1,'#432d21',21);
    if (taxi.nitro>0) arc(191,.42,.42+.58*taxi.nitro,'#52cadd',19);
    arc(170,0,1,'#eda96b',2);arc(164,.8,1,'#e44029',10);
    g.textAlign='center';g.textBaseline='middle';g.font='italic bold 22px Arial';
    g.fillStyle='#ffdda4';
    for(let i=0;i<=45;i++){
      const theta=start+sweep*i/45;
      const x=Math.cos(theta),y=Math.sin(theta);
      g.beginPath();g.moveTo(x*166,y*166);
      const r=i%5?156:143;
      g.lineTo(x*r,y*r);g.lineWidth=i%5?2:5;g.strokeStyle='#ffe2ac';g.stroke();
      if (!(i%5)) g.fillText(i/5,x*123,y*123);
    }
    g.rotate(start+sweep*clamp(needle/((Number(taxi.gear)||1)*47+14)));
    g.fillStyle='#fff0da';g.shadowColor='#ff391a';g.shadowBlur=12;
    g.beginPath();g.moveTo(159,0);g.lineTo(-20,-6);g.lineTo(-20,6);g.fill();
    g.beginPath();g.arc(0,0,11,0,TAU);g.fill();g.restore();
  }
  function grids(){
    const points=[];
    if (session.trafficOn && !session.race && !trip.riding && !trip.boarding &&
        !trip.leaving && isNight() && taxi.viaduct===null) {
      const i=Math.round((taxi.x-warp(taxi.z))/128), j=Math.round(taxi.z/128);
      for(let a=i-1;a<=i+1;a++) for(let b=j-1;b<=j+1;b++) {
        if ((a+b)%2===0) points.push([a*128+warp(b*128),b*128]);
      }
    }
    session.atGrid=points.some(([x,z])=>hypot(x-taxi.x,z-taxi.z)<24);
    return points;
  }
  function instruments() {
    let a = session.race,
      local = localZ(taxi.z);
    let note = a
      ? a.go > session.time
        ? 'СТАРТ   ' + Math.ceil(a.go - session.time)
        : session.time - a.go < 0.8
          ? 'ГАЗ'
          : Math.round(a.left || 0) + ' м  /  ' + (a.lead >= 0 ? '+' : '−') + Math.round(abs(a.lead)) + ' м'
      : session.time < session.actionUntil
        ? session.actionText
        : taxi.viaduct !== null && local > 124 && local < 204
          ? '↖   ВЫБЕРИ ВЕТКУ   ↗'
          : '';
    let invite = !session.race && (trafficState.rival || session.atGrid);
    if (a?.duel && local > 98 && local < 204) note = 'Выбери любую ветку  ·  Встретимся у съезда';
    if (invite) note = 'Ночной заезд   ·   R  R   —   вызвать на заезд';
    $('prompt').style.top = invite ? 'auto' : '16vh';
    $('prompt').style.bottom = invite ? '16vh' : 'auto';
    $('prompt').hidden = !note;
    $('prompt').textContent = note;
    $('heat').style.transform = 'scaleX(' + clamp(bonus.streak) + ')';
    $('heat').style.background = bonus.flowTime ? '#9dfff1' : '#ff7245';
    $('flowLabel').textContent =
      bonus.driftText ||
      (session.time < bonus.noteEnd
        ? bonus.noteBonus
        : bonus.flowTime
          ? 'FLOW  ' + Math.ceil(bonus.flowTime)
          : 'FLOW');
    $('boxMirror').hidden = !camera.mirrorOn || !session.running;
    mirrorImage();
  }
  const map = $('map').getContext('2d');
  function dashboard() {
    if (!session.running) return;
    const starts = grids();
    instruments();
    let g = map,
      route = pathTo(),
      d = trip.target ? hypot(trip.target[0] - taxi.x, trip.target[1] - taxi.z) : 0;
    let crumbs = route.map(([a, b]) => [a + warp(b), b]);
    let meters = crumbs.reduce(
      (s, v, i) => s + (i ? hypot(v[0] - crumbs[i - 1][0], v[1] - crumbs[i - 1][1]) : 0),
      0,
    );
    let dist = meters > 1000 ? (meters * 0.001).toFixed(1) + ' км' : Math.round(meters) + ' м';
    if (d < 39) dist = Math.round(d) + ' м';
    $('speed').textContent = Math.round(abs(taxi.speed) * 3.6);
    $('gear').textContent = abs(taxi.speed) < 0.25 ? 'N' : taxi.speed < 0 ? 'R' : taxi.gear;
    $('charge').style.transform = 'scaleX(' + taxi.nitro + ')';
    $('district').textContent = names[weather.region];
    $('time').textContent = hours[weather.region] + '  /  $' + trip.earned.toFixed(2);
    gauges();
    $('state').style.opacity = trip.onDuty ? 1 : 0.68;
    $('notice').textContent = trip.onDuty
      ? trip.riding
        ? 'В пути  ·  ' + dist
        : trip.leaving > 0
          ? 'Оплачено  ·  $' + trip.fare.toFixed(2)
          : trip.boarding > 0
            ? 'Посадка'
            : dist + '  ·  На линии'
      : 'Без заказов';
    $('address').textContent = !trip.onDuty
      ? 'T  ·  На линию'
      : trip.leaving > 0
        ? trip.stopName
        : trip.boarding > 0
          ? 'Открывается дверь'
          : canStop()
            ? (trip.riding ? 'Остановись  ·  Пробел' : 'Остановись и посигналь  ·  R')
            : trip.riding
              ? trip.stopName
              : 'Пассажир';
    $('caption').hidden = !trip.subtitle;
    $('caption').textContent = trip.subtitle;
    if (session.race || (!trip.target && !trip.leaving)) {
      $('notice').textContent = session.race
        ? '4 поворота   /   $100'
        : trip.onDuty
          ? 'На линии'
          : 'Свободная поездка';
      $('address').textContent = session.race
        ? 'G  ·  Выйти из заезда'
        : isNight() && session.trafficOn
          ? 'G  ·  Ночной заезд'
          : 'B  ·  Снять кадр';
    }
    g.save();
    g.clearRect(0, 0, 340, 340);
    g.translate(170, 170);
    function circle(r) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
    }
    circle(167);
    g.fillStyle = 'rgba(16,17,15,.88)';
    g.fill();
    g.strokeStyle = '#efd19e9c';
    g.lineWidth = 3;
    g.stroke();
    g.clip();
    g.rotate(-taxi.yaw);
    let sc = session.race ? 0.97 : !trip.riding ? 1.02 : lerp(2.42, 1.06, clamp(d / 290));
    g.scale(sc, -sc);
    g.translate(-taxi.x, -taxi.z);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      let u = (Math.round((taxi.x - warp(taxi.z)) / 128) + i) * 128,
        v = (Math.round(taxi.z / 128) + i) * 128;
      g.beginPath();
      for (let k = -194; k <= 194; k += 4) g.lineTo(u + warp(taxi.z + k), taxi.z + k);
      g.lineWidth = 15 + 2 * avenue(Math.round(u / 128));
      g.strokeStyle = '#766f61';
      g.stroke();
      g.beginPath();
      g.moveTo(taxi.x - 194, v);
      g.lineTo(taxi.x + 194, v);
      g.lineWidth = 15 + 2 * avenue(Math.round(v / 128));
      g.stroke();
      g.lineWidth = 1;
      g.strokeStyle = '#998e79';
      g.stroke();
    }
    if (weather.region === 2) {
      let X = Math.round((taxi.x - warp(taxi.z)) / span) * span,
        Z = Math.round(taxi.z / span) * span;
      for (let s of [-1, 1]) {
        g.beginPath();
        for (let n = 68; n <= 700; n += 4) g.lineTo(routePoint(X, Z + n, s), Z + n);
        g.lineWidth = 10;
        g.strokeStyle = s < 0 ? '#ff7486' : '#83f5dc';
        g.stroke();
      }
      for (let t of [68, 700]) {
        g.beginPath();
        g.arc(X + warp(Z + t), Z + t, 7 / sc, 0, TAU);
        g.strokeStyle = '#f4f7dd';
        g.lineWidth = 2 / sc;
        g.stroke();
      }
    }
    if (session.race) {
      g.beginPath();
      g.moveTo(taxi.x, taxi.z);
      for (let j = session.race.index; j < min(session.race.pts.length, session.race.index + 138); j++) {
        let { a, b } = session.race.pts[j];
        g.lineTo(raceLine(a, b), b);
      }
      g.lineWidth = 6 / sc;
      g.strokeStyle = '#ff643c';
      g.stroke();
      let [a, b] = racerPosition(session.race, session.race.meters);
      g.fillStyle = '#68ffff';
      g.beginPath();
      g.arc(a, b, 9, 0, TAU);
      g.fill();
      for (let t of session.race.turns)
        if (t > session.race.progress) {
          let [a, b] = racerPosition({ ...session.race, lane: 0 }, t);
          g.beginPath();
          g.arc(a, b, 7, 0, TAU);
          g.fillStyle = '#ffd077';
          g.fill();
        }
    }
    function marker([x,z],flag) {
      g.save();g.translate(x,z);g.scale(1/sc,-1/sc);g.rotate(taxi.yaw);
      g.fillStyle=flag?'#84ebfa':'#ffc35d';
      g.beginPath();g.arc(0,0,flag?15:12,0,TAU);g.fill();
      g.lineWidth=2;g.strokeStyle='#241a17';g.stroke();
      g.fillStyle='#1e1614';
      if(flag) {
        for(let i=0;i<9;i+=2) g.fillRect((i%3)*6-9,Math.floor(i/3)*6-9,6,6);
      } else {
        g.beginPath();g.arc(0,-4,3.5,0,TAU);g.fill();
        g.beginPath();g.arc(0,6,6,Math.PI,TAU);g.fill();
      }
      g.restore();
    }
    starts.forEach(pos=>marker(pos,true));
    if (trip.onDuty && !session.race && !trip.riding)
      for(const p of trip.waiting || []) if(p.pos!==trip.target) marker(p.pos,false);
    if (route.length) {
      g.beginPath();
      for (let j = 0; j < route.length; j++) {
        let [a, b] = route[j];
        if (j) {
          let [u, v] = route[j - 1];
          for (let k = 1, N = max(1, Math.ceil(abs(v - b) / 5)); k <= N; k++) {
            let t = k / N,
              B = lerp(v, b, t);
            g.lineTo(lerp(u, a, t) + warp(B), B);
          }
        } else g.moveTo(a + warp(b), b);
      }
      g.lineWidth = 7 / sc;
      g.strokeStyle = '#ffbc39';
      g.stroke();
      let f = min(1, 146 / sc / max(0.1, d));
      g.beginPath();
      g.arc(taxi.x + (trip.target[0] - taxi.x) * f, taxi.z + (trip.target[1] - taxi.z) * f, 12 / sc, 0, TAU);
      g.fillStyle = trip.riding ? '#ff7048' : '#ffc439';
      g.fill();
      g.lineWidth = 3 / sc;
      g.strokeStyle = '#fff0db';
      g.stroke();
    }
    g.restore();
    g.save();
    g.translate(170, 170);
    g.beginPath();
    g.moveTo(0, -22);
    g.lineTo(15, 15);
    g.lineTo(0, 9);
    g.lineTo(-15, 15);
    g.closePath();
    g.strokeStyle = '#15120a';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#fff9de';
    g.fill();
    g.restore();
  }
  return { dashboard };
}
