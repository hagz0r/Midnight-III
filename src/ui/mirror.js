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
  sheet.src='faces-v5.png';
  function buffer(w,h){
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    return c.getContext('2d');
  }
  const face=buffer(444,260), feather=face.createLinearGradient(0,0,444,0);
  for(const [x,a] of [[0,0],[.1,1],[.72,1],[.87,.7],[1,0]])
    feather.addColorStop(x,'rgba(0,0,0,'+a+')');
  let lastDriver=-1;
  // Eyes and mouth centres in the reference sheet. Keep the silhouette stable
  // during speech by sampling only the lips from the alternate exposures.
  const cast=[
    // idle frame, eye x/y, lip x/y, alternate lip positions, pauses after lines
    [0,46,50,44,81,[[321,195],[49,308]],[4,5,11,0]],
    [0,420,48,425,81,[[593,198],[425,311]],[9,10,11,10,11]],
    [0,788,46,794,77,[[963,198]],[10,5,11,3]],
    [5,1236,164,1247,196,[[1149,187],[1329,187],[1419,186]],[0,10,4,8,5]],
    [0,65,414,69,443,[[247,556],[332,556]],[4,10,9,10,11]],
    [5,509,534,516,564,[[607,565],[427,674]],[8,9,11,9,4]],
    [0,792,411,796,439,[[976,550],[1062,554]],[5,4,9,11,0]],
    [0,1150,413,1158,439,[[1327,561],[1152,681]],[4,10,11,9,5]],
    [0,97,779,109,807,[[302,920],[478,919],[664,919]],[10,8,11,9]],
    [0,823,782,826,825,[],[]],
  ];
  const rows=[6,125,242,367,485,605,729,852,971,1082];
  const layer=buffer(240,220), mask=layer.createLinearGradient(0,0,240,0);
  for(const [x,a] of [[0,0],[.20,0],[.25,.45],[.31,1],[.69,1],[.75,.45],[.80,0],[1,0]])
    mask.addColorStop(x,'rgba(0,0,0,'+a+')');
  function passenger(id,t){
    if(!cast[id]) return;
    const [base,ex,ey,mx,my,lips,beats]=cast[id];
    const age=t-trip.seatAt, pause=t-trip.mouthUntil;
    const speaking=lips.length && trip.line>0 && pause<0;
    const beat=beats[trip.line-1];
    const blink=mod(age+id*.37,3.7+.13*id);
    let frame=base;
    if(!speaking){
      if(id===9 && age>9 && age<10.8) frame=4;
      else if(pause>=0 && pause<1.22 && beat!=null) frame=beat;
      else if(blink<.16) frame=blink>.035 && blink<.125?2:1;
      else if(mod(age+id,8.3)>6.9) frame=id===5?9:4;
    }
    const wide=id>=8, w=wide?180:89, row=(wide?6:floor(id/4)*3)+floor(frame/4);
    const x0=wide?(id-8)*724+[5,189,368,544][frame%4]:(id%4)*362+[6,96,185,274][frame%4];
    const sx=wide?Math.min(x0,1448-w):x0;
    const y=rows[row],h=row===8?110:113;
    const scale=wide?1.68:1.82;
    // Anchor the two most frequent poses on their eye line.
    const match=frame===base || (base===0 && frame<=2);
    const cx=120-w*scale/2+(match?clamp((w/2-(ex-sx+(frame-base)*w))*scale,-10,10):0);
    const cy=match?clamp(86-(ey-y)*scale,1,18):110-h*scale/2;
    layer.globalCompositeOperation='source-over';
    layer.clearRect(0,0,240,220);
    layer.drawImage(sheet,sx+2,y+2,w-5,h-4,cx,cy,w*scale,h*scale);
    if(speaking){
      const elapsed=t-trip.spokeAt;
      const line=stories[trip.guest].lines[trip.line-1][2];
      const ch=line[Math.min(line.length-1,floor(elapsed*line.length/(trip.mouthUntil-trip.spokeAt)))];
      const openness=.5+.5*sin(elapsed*29+sin(elapsed*11));
      if(openness>.18 && !/[ .,!?мпб]/i.test(ch)){
        const [u,v]=lips[/[оуёю]/i.test(ch)?lips.length-1:openness>.78&&lips.length>1?1:0];
        const dx=cx+(mx-sx)*scale;
        const dy=cy+(my-y)*scale;
        const rw=wide?23:14,rh=wide?11:8;
        layer.save();layer.translate(dx,dy);layer.scale(scale,scale*(.48+.52*openness));
        layer.beginPath();layer.ellipse(0,0,rw,rh,0,0,TAU);layer.clip();
        layer.drawImage(sheet,u-rw,v-rh,rw*2,rh*2,-rw,-rh,rw*2,rh*2);
        layer.restore();
      }
    }
    layer.globalCompositeOperation='destination-in';
    layer.fillStyle=mask;layer.fillRect(0,0,240,220);
    g.save();
    g.translate(701+sin(t*.71+id)*5-taxi.steer*6,109+sin(age*2.5)*2+camera.impact*12);
    g.rotate(.015*sin(t+id)-taxi.steer*.035+(speaking ? .012*sin(age*7):0));
    g.globalAlpha=clamp(age*3);
    // Move in to the face, feather toward the pillars, keep the eyes in frame.
    const breath=1+.014*sin(age*2.8+id);
    const scaleX=(wide?1.88:2.04)*breath;
    const scaleY=(wide?1.57:1.43)*breath;
    g.scale(scaleX,scaleY);
    g.drawImage(layer.canvas,-120,-108);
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
      // Feather on a separate layer so masking never cuts into the rear view.
      if (frame!==lastDriver) {
        face.globalCompositeOperation='source-over';
        face.clearRect(0,0,444,260);
        face.drawImage(driver,33+437*(frame%4),44+287*floor(frame/4),397,233,0,0,444,260);
        face.globalCompositeOperation='destination-in';
        face.fillStyle=feather;
        face.fillRect(0,0,444,260);
        lastDriver=frame;
      }
      g.drawImage(face.canvas,-222,-142);
      g.restore();
    }
    if (trip.riding && sheet.naturalWidth)
      passenger(stories[trip.guest].sheetIndex,t);
    const pos=mod((taxi.x+taxi.z)*12+t*24,1440)-240;
    const glint=g.createLinearGradient(pos-200,0,pos+200,0);
    glint.addColorStop(0,'transparent');glint.addColorStop(.5,light);glint.addColorStop(1,'transparent');
    g.globalAlpha=.15;g.fillStyle=glint;g.fillRect(0,0,960,220);g.globalAlpha=1;
  }
  return {mirrorImage};
}
