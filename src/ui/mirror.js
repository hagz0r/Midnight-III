'use strict';

function createMirror({ camera, session, trip, taxi, weather }, stories) {
  const { floor, sin, abs, PI, cos } = Math;
  const { smooth, clamp, mod, TAU } = GameMath;
  const portrait = $('mirrorFilm').getContext('2d');
  const glassStyles = [
    ['#f4a741', '#1c574f', 'sepia(.24) contrast(1.1)'],
    ['#ffe3c1', '#576876', 'saturate(.7) contrast(1.03)'],
    ['#35f7ca', '#a50944', 'contrast(1.13) saturate(1.25)'],
    ['#ff438c', '#6b2876', 'saturate(1.28)'],
    ['#bbd4fb', '#123246', 'saturate(.52) brightness(.96)'],
    ['#ffffff', '#252525', 'grayscale(1) contrast(1.22)'],
    ['#ff607c', '#282971', 'contrast(1.12) saturate(1.08)'],
    ['#ffd142', '#925632', 'sepia(.34) brightness(1.14)'],
  ];
  const g = portrait, driver = new Image(), sheet = new Image();
  driver.src = 'driver.png';
  sheet.src = 'cast.jpeg';
  // Eye centres and lips in casting-sheet pixels. Glasses and closed eyes stay intact.
  const marks = [
    [43,112,84,109,58,145],[231,124,270,119,256,157],[449,113,486,116,479,151],
    [599,103,642,105,624,133],[801,119,838,119,831,155],[0,0,0,0,995,150],[1145,126,1190,130,1176,159],
    [68,290,107,294,91,328],[0,0,0,0,244,315],[407,290,449,281,428,318],
    [600,286,641,291,640,312],[774,298,816,280,809,320],[975,292,1011,287,1015,312],[0,0,0,0,1191,312],
    [33,445,77,451,49,478],[240,453,280,449,256,478],[0,0,0,0,463,476],
    [614,442,650,450,642,480],[798,448,835,452,822,474],[0,0,0,0,988,484],[0,0,0,0,1167,460],
    [30,596,73,597,47,628],[243,597,283,603,265,624],[0,0,0,0,447,630],
    [600,590,643,597,622,618],[780,601,823,599,806,630],[965,599,1006,596,990,623],[0,0,0,0,1160,627],
  ];
  const layer = document.createElement('canvas');
  layer.width=260; layer.height=260;
  const pen=layer.getContext('2d');
  function oval(x,y,w,h,color,angle=0) {
    pen.fillStyle=color;
    pen.beginPath();
    pen.ellipse(x,y,w,h,angle,0,TAU);
    pen.fill();
  }
  function passenger(id,x,t) {
    const u=8+182*(id%7), v=[71,246,408,557][floor(id/7)];
    const [a,b,c,d,e,f]=marks[id];
    const speaking=trip.speaker===id && t<trip.mouthUntil;
    const phase=t*(1.3+id%5*.17)+id;
    const motion=sin(phase)*.5+sin(phase*.46)*.5;
    const glance=sin(t*1.76+id);
    const blink=clamp(1-abs(mod(t+id*.79,3.1+id%4*.49)-.12)/.105);
    const open=speaking ? abs(sin((t-trip.spokeAt)*13.9))*(.6+.4*cos(phase*3)) : 0;
    pen.setTransform(2,0,0,2,0,0);
    pen.clearRect(0,0,130,130);
    pen.drawImage(sheet,u,v,128,116,0,0,128,116);
    pen.save();
    pen.translate(-u,-v);
    if (a) for (const [px,py] of [[a,b],[c,d]]) {
      const tilt=Math.atan2(d-b,c-a);
      if (blink>.1) {
        oval(px,py,12,6*blink,'#82422f',tilt);
        oval(px,py+2,11,1.2,'#251013',tilt);
      } else {
        pen.drawImage(sheet,px-8,py-3,16,6,px-8+glance*1.6,py-3,16,6);
      }
    }
    if (open>.06) {
      const tilt=a?Math.atan2(d-b,c-a):-.1;
      oval(e,f+open,9+open*2,1+open*5,'#250d13',tilt);
      oval(e,f-1,7,open*1.45,'#e4b49a',tilt);
    }
    pen.restore();
    pen.globalCompositeOperation='destination-in';
    const fade=pen.createRadialGradient(62,55,34,62,55,63);
    fade.addColorStop(0,'black');fade.addColorStop(1,'transparent');
    pen.fillStyle=fade;pen.fillRect(0,0,130,130);
    pen.globalCompositeOperation='source-over';
    g.save();
    g.translate(x+motion*8,120+sin(phase)*3+open*5+camera.impact*24);
    g.rotate(motion*.064+taxi.steer*.035+(speaking?sin(t*6)*.022:0));
    g.transform(1,0,.05*glance,1,0,0);
    const size=trip.cast.length===2?282:330;
    g.globalAlpha=(speaking?1:.91)*clamp((t-trip.seatAt)*3);
    g.drawImage(layer,-size/2,-size/2,size,size);
    g.restore();
  }
  let previous=-1, startled=0;
  function mirrorImage() {
    if (!camera.mirrorOn || !session.running) return;
    const t=session.time, [light,,grade]=glassStyles[weather.region];
    if (previous!==weather.region) {
      previous=weather.region;
      $('boxMirror').style.backdropFilter=grade;
      g.canvas.style.filter=grade;
    }
    if (camera.impact>.12) startled=t+.86;
    const look=taxi.steer;
    const reply=trip.riding && t-trip.spokeAt<1.4 && t-trip.spokeAt>.45;
    const frame=startled>t ? (startled-t>.57?8:3)
      : mod(t,4.1)<.115 ? 4 : abs(look)>.16 ? (look<0?1:2)
      : reply ? 9 : trip.riding && t-trip.seatAt<1 ? 7 : sin(t*.95)>.65?5:0;
    g.clearRect(0,0,960,220);
    const shade=g.createLinearGradient(0,0,960,0);
    shade.addColorStop(0,'#120906');shade.addColorStop(.45,'#100606ee');
    shade.addColorStop(.6,'#17080644');shade.addColorStop(1,'#130804aa');
    g.fillStyle=shade;g.fillRect(0,0,960,220);
    if (driver.naturalWidth) {
      g.save();
      g.translate(244+look*9,103+sin(t*2)*2+camera.impact*17);
      g.rotate(look*.019);
      g.drawImage(driver,33+437*(frame%4),44+287*floor(frame/4),397,233,-222,-142,444,260);
      g.restore();
    }
    if (trip.riding && sheet.naturalWidth)
      trip.cast.forEach((id,i)=>passenger(id,trip.cast.length===1?689:581+209*i,t));
    const pos=mod((taxi.x+taxi.z)*12+t*24,1440)-240;
    const glint=g.createLinearGradient(pos-200,0,pos+200,0);
    glint.addColorStop(0,'transparent');glint.addColorStop(.5,light);glint.addColorStop(1,'transparent');
    g.globalAlpha=.15;g.fillStyle=glint;g.fillRect(0,0,960,220);g.globalAlpha=1;
  }
  return {mirrorImage};
}
