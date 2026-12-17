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
  const meter=document.createElement('canvas');
  meter.width=700;meter.height=260;
  const readout=meter.getContext('2d');
  $('state').replaceChildren(meter);
  let lastReading='';
  function fareMeter(value,on){
    const s=value.toFixed(2), key=s+on;
    if(key===lastReading)return;
    lastReading=key;
    $('state').setAttribute('aria-label','$'+s);
    $('state').classList.toggle('busy',on);
    const g=readout;
    g.clearRect(0,0,700,260);
    g.save();g.font='bold 49px Georgia';g.textAlign='center';
    g.fillStyle='#e4a863';g.shadowColor='#150600';g.shadowBlur=4;
    g.fillText('TAXI  METER',374,60);g.restore();
    g.save();g.translate(636,191);g.transform(1,0,-.15,1,0,0);
    const width=68*(s.length-1)+22;
    g.scale(min(1,395/width),1);
    g.fillStyle='#ff930e';g.shadowColor='#ff4400';g.shadowBlur=13;
    let x=-width;
    for(const ch of s){
      if(ch==='.'){g.fillRect(x+3,-12,12,12);x+=22;continue}
      const bits=[63,6,91,79,102,109,125,7,127,111][+ch];
      for(const [i,[a,b,vertical]] of [[8,-78,0],[53,-73,1],[53,-34,1],[8,0,0],[3,-34,1],[3,-73,1],[8,-39,0]].entries()){
        g.save();g.translate(x+a,b);if(vertical)g.rotate(Math.PI/2);
        const len=vertical?29:40;
        g.beginPath();g.moveTo(0,0);g.lineTo(5,-5);g.lineTo(len-5,-5);g.lineTo(len,0);g.lineTo(len-5,5);g.lineTo(5,5);g.closePath();
        g.globalAlpha=bits&(1<<i)?1:.045;g.fill();g.restore();
      }
      x+=68;
    }
    g.restore();
    g.save();g.font='italic 90px Georgia';g.fillStyle='#ff930e';g.shadowColor='#fc4800';g.shadowBlur=11;g.fillText('$',205,187);g.restore();
  }
  function printPhotos(){
    const card=document.createElement('span'), img=document.createElement('i');
    const id=trip.riding?trip.cast[0]:(photos[0]??0);
    img.style.backgroundPosition=(8+182*(id%7))/11.68+'% '+[71,246,408,557][Math.floor(id/7)]/6.08+'%';
    card.append(img);
    const city=document.createElement('span'), shot=document.createElement('canvas');
    shot.width=220;shot.height=220;const g=shot.getContext('2d');
    const sky=g.createLinearGradient(0,0,0,220);
    ['#130a18','#671536','#ec4927','#190a16'].forEach((c,i)=>sky.addColorStop([0,.52,.78,1][i],c));
    g.fillStyle=sky;g.fillRect(0,0,220,220);
    const random=GameMath.rng(612);
    for(let x=0;x<220;x+=11){
      const top=122+random()*52;
      g.fillStyle='#120b14';g.fillRect(x,top,13,100);
      for(let y=top+5;y<215;y+=6)if(random()<.45){g.fillStyle='#bd4f2c';g.fillRect(x+4,y,2,2)}
    }
    g.fillStyle='#090810';g.translate(54,64);
    g.beginPath();g.moveTo(-4,0);g.quadraticCurveTo(3,55,-22,166);g.lineTo(-9,166);g.quadraticCurveTo(7,54,2,0);g.fill();
    for(let i=0;i<10;i++){
      g.save();g.rotate(i*.61);const r=40+random()*30;
      g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(28,-27,r,17);
      for(let j=10;j>0;j--){const t=j/11;g.lineTo(t*r,17*t*t-38*t*(1-t)+random()*6);g.lineTo(t*r-2,17*t*t-38*t*(1-t)-5)}
      g.fill();g.restore();
    }
    city.append(shot);
    $('souvenirs').replaceChildren(card,city);
  }
  let shown=-1;
  function gauges() {
    if(trip.rides>rides && trip.cast?.length){
      photos=[...trip.cast,...photos].slice(0,2);
      try {localStorage.setItem('night.photos',JSON.stringify(photos))}catch{}
    }
    rides=trip.rides;
    const id=trip.riding?trip.cast[0]:(photos[0]??0);
    if(shown!==id){shown=id;printPhotos()}
    amount+=((trip.riding || trip.leaving?trip.fare:trip.earned)-amount)*.23;
    fareMeter(amount,!!(trip.riding||trip.boarding));
    if(innerWidth<691)return;
    const g=dial;
    g.clearRect(0,0,566,440);
    function ring(r,a,b,w,c){
      g.beginPath();g.arc(0,0,r,a,b);g.strokeStyle=c;g.lineWidth=w;g.stroke();
    }
    function disc(r){
      const grad=g.createLinearGradient(0,-r,0,r);
      grad.addColorStop(0,'#312d2b');grad.addColorStop(.48,'#131212');grad.addColorStop(1,'#08080a');
      g.beginPath();g.arc(0,0,r,0,TAU);g.fillStyle=grad;g.fill();
      ring(r,0,TAU,3,'#090808');
    }
    function pointer(a,r){
      g.save();g.rotate(a);g.shadowColor='#000';g.shadowBlur=7;
      ring(8,0,TAU,10,'#d3d0c8');
      g.fillStyle='#aaa8a5';g.beginPath();g.moveTo(r,0);g.lineTo(0,-7);g.lineTo(-6,0);g.lineTo(0,7);g.fill();
      g.beginPath();g.moveTo(r,0);g.lineTo(0,-5);g.lineTo(0,-2);g.fillStyle='#f9f7ec';g.fill();g.restore();
    }
    function marks(r,start,sweep,count,numbers,size){
      g.textBaseline='middle';g.textAlign='center';g.font='italic 800 '+size+'px Arial';
      g.fillStyle='#fffaf0';g.shadowColor='#000';g.shadowBlur=3;
      for(let i=0;i<=count;i++){
        const t=start+sweep*i/count;
        ring(r,t-.011,t+.011,i%2?10:16,'#faf7ed');
        if(numbers[i]!=null)g.fillText(numbers[i],Math.cos(t)*(r-size),Math.sin(t)*(r-size));
      }
    }
    g.save();g.translate(346,242);disc(182);
    const start=Math.PI/2,end=5.54;
    ring(161,start,end,24,'#373433');ring(161,4.84,end,20,'#a32d2b');
    ring(80,1.88,4.45,10,'#403e3d');
    ring(201,3.15,end,24,'#131315');
    ring(201,3.15,3.15+2.39*clamp(taxi.nitro),22,'#328eae');
    for(let t=3.21;t<5.08;t+=.113)ring(205,t,t+.014,11,'#0d151b');
    g.save();g.rotate(5.28);g.translate(201,0);g.rotate(Math.PI/2);g.font='bold italic 20px Arial';g.fillStyle='#0b1920';g.fillText('N₂O',-12,7);g.restore();
    marks(158,start,end-start,18,{0:0,2:1,4:2,6:3,8:4,10:5,12:6,14:7,16:8,18:9},29);
    const gear=Number(taxi.gear)||1;
    needle+=(clamp(.095+abs(taxi.speed)*3.6/(gear*42+16),.095,1)-needle)*.17;
    pointer(start+needle*(end-start),152);
    g.restore();
    g.save();g.translate(100,332);disc(89);
    ring(77,1.72,5.54,17,'#39383a');ring(77,1.72,2.19,16,'#ac302d');ring(77,5.08,5.54,16,'#ac302d');
    marks(77,1.72,3.82,10,{0:'−30',4:'0',10:'30'},18);
    pointer(Math.PI+clamp(camera.acceleration||0,-1,1)*1.38,80);
    g.restore();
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
        : taxi.viaduct !== null && ((local > 83 && local < 148)||(local > 354 && local < 414))
          ? '↖   ВЫБЕРИ ВЕТКУ   ↗'
          : '';
    let invite = !session.race && (trafficState.rival || session.atGrid);
    if (a?.duel && ((local > 83 && local < 148)||(local > 354 && local < 414))) note = 'Выбери любую ветку  ·  Встретимся у съезда';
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
    const roadX=(a,b)=>a+warp(b)+(Roads.crossing(Math.round(a/128),b)?.shift||0);
    let crumbs = route.map(([a, b]) => [roadX(a,b), b]);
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
    if(weather.region===1){
      const col=Math.round((taxi.x-warp(taxi.z))/128);
      g.fillStyle='#276275';
      for(let j=Math.floor(taxi.z/128)-2;j<=Math.floor(taxi.z/128)+2;j++)
        if(Roads.canalRow(col,j))g.fillRect(taxi.x-195,j*128+54,390,20);
    }
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      let u = (Math.round((taxi.x - warp(taxi.z)) / 128) + i) * 128,
        v = (Math.round(taxi.z / 128) + i) * 128;
      g.beginPath();
      for (let k = -194; k <= 194; k += 4) g.lineTo(roadX(u,taxi.z+k), taxi.z + k);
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
            g.lineTo(roadX(lerp(u,a,t),B), B);
          }
        } else g.moveTo(roadX(a,b), b);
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
