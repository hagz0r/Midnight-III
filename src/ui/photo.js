'use strict';

function createPhotoMode({ camera, session, weather }, cv, lifecycle) {
  const { run, togglePause } = lifecycle;
  const { clamp } = GameMath;
  const { names } = Districts;
  const { min, floor } = Math;
  let shutter = false,
    roll = [],
    filmID = 1,
    photoPaused = false,
    libraryDB = null;
  function restoreRoll() {
    if (!window.indexedDB) return;
    try {
      let req = indexedDB.open('midnight-negative-2', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('roll');
      req.onsuccess = () => {
        libraryDB = req.result;
        let q = libraryDB.transaction('roll').objectStore('roll').get(1);
        q.onsuccess = () => {
          if (q.result && !roll.length) {
            roll = q.result.roll;
            filmID = q.result.id;
            if (camera.albumOpen) layoutRoll();
            updateStock();
          }
        };
      };
    } catch {}
  }
  function storeRoll() {
    try {
      if (libraryDB)
        libraryDB.transaction('roll', 'readwrite').objectStore('roll').put({ roll, id: filmID }, 1);
    } catch {}
  }
  function updateStock() {
    $('stock').textContent = 36 - roll.length + ' / 36';
  }
  function takeMode() {
    if (!session.running) run();
    if (!camera.shooting) {
      photoPaused = session.paused;
      if (!session.paused) togglePause();
      camera.shooting = true;
      camera.drag = null;
      camera.orbitAngle = camera.view;
      camera.orbitTilt = -0.086;
      camera.orbitHeight = 3.4;
      camera.orbitRange = 9.3;
      $('menu').hidden = true;
      $('camTools').hidden = false;
      updateStock();
    } else {
      camera.shooting = false;
      shutter = false;
      camera.drag = null;
      $('camTools').hidden = true;
      if (!photoPaused) togglePause();
      else $('menu').hidden = false;
    }
  }
  function orbitStart(e) {
    cv.setPointerCapture(e.pointerId);
    camera.drag = [e.clientX, e.clientY, camera.orbitAngle, camera.orbitHeight];
  }
  function orbit(e) {
    if (camera.drag) {
      camera.orbitAngle = camera.drag[2] - ((e.clientX - camera.drag[0]) * 6.7) / innerWidth;
      camera.orbitHeight = clamp(
        camera.drag[3] + ((e.clientY - camera.drag[1]) * 15) / innerHeight,
        0.44,
        13,
      );
    }
  }
  cv.onwheel = (e) => {
    if (camera.shooting) {
      e.preventDefault();
      camera.orbitRange = clamp(camera.orbitRange + e.deltaY * 0.013, 3.45, 15);
    }
  };
  function photoKey(k) {
    if (camera.albumOpen) {
      if (['KeyK', 'Escape', 'KeyB'].includes(k)) album();
      return;
    }
    if (k === 'KeyB' || k === 'Escape') takeMode();
    if (k === 'KeyK') album();
    if (k === 'Space' || k === 'Enter') shutter = true;
    if (k === 'ArrowUp' || k === 'KeyW') camera.orbitTilt -= 0.039;
    if (k === 'ArrowDown' || k === 'KeyS') camera.orbitTilt += 0.039;
    if (k === 'KeyA') camera.orbitAngle -= 0.17;
    if (k === 'KeyD') camera.orbitAngle += 0.17;
  }
  function processShot() {
    if (!shutter || camera.albumOpen) return;
    shutter = false;
    if (roll.length >= 36) {
      album();
      return;
    }
    roll.push({
      location: names[weather.region],
      source: cv.toDataURL('image/jpeg', 0.945),
      lens: $('lensMM').value,
    });
    $('camTools').animate?.([{ background: '#fff9' }, { background: 'transparent' }], { duration: 195 });
    updateStock();
    storeRoll();
  }
  function layoutRoll() {
    $('countRoll').textContent = '№ ' + filmID + '   ·   ' + roll.length + ' / 36';
    $('photos').textContent = '';
    $('photoTip').textContent = roll.length
      ? 'Нажми на кадр, чтобы скачать его.'
      : 'На плёнке ещё нет кадров. Нажми B во время поездки.';
    $('sheetSave').disabled = !roll.length;
    $('newRoll').disabled = !roll.length;
    for (let [i, f] of roll.entries()) {
      let el = document.createElement('a'),
        pic = document.createElement('img');
      pic.src = el.href = f.source;
      el.download = 'MIDNIGHT-' + filmID + '-' + (i + 1) + '.jpg';
      el.textContent = String(i + 1).padStart(2, '0') + '    ' + f.location + '  /  ' + f.lens + ' mm';
      el.appendChild(pic);
      $('photos').appendChild(el);
    }
  }
  function album() {
    if (camera.albumOpen) {
      camera.albumOpen = false;
      $('contactSheet').hidden = true;
      if (camera.shooting) {
        $('camTools').hidden = false;
        return;
      }
      if (!photoPaused) togglePause();
      else $('menu').hidden = false;
      return;
    }
    if (!camera.shooting) {
      photoPaused = session.paused;
      if (!session.paused) togglePause();
    }
    $('menu').hidden = $('camTools').hidden = true;
    $('contactSheet').hidden = false;
    camera.albumOpen = true;
    layoutRoll();
  }
  async function saveSheet() {
    if (!roll.length) return;
    let sheet = document.createElement('canvas'),
      g = sheet.getContext('2d'),
      cols = min(4, roll.length),
      a = roll.slice();
    sheet.width = cols * 550 + 32;
    sheet.height = 100 + Math.ceil(a.length / cols) * 358;
    g.fillStyle = '#0e0e0e';
    g.fillRect(0, 0, sheet.width, sheet.height);
    g.fillStyle = '#ffb64a';
    g.font = 'bold 31px Helvetica';
    g.fillText('MIDNIGHT    /    ROLL ' + filmID, 28, 55);
    for (let [i, f] of a.entries()) {
      let pic = new Image();
      pic.src = f.source;
      await pic.decode();
      let X = 30 + (i % cols) * 550,
        Y = 95 + floor(i / cols) * 358,
        m = min(522 / pic.width, 293 / pic.height);
      g.drawImage(
        pic,
        X + (522 - pic.width * m) / 2,
        Y + (293 - pic.height * m) / 2,
        pic.width * m,
        pic.height * m,
      );
      g.font = '18px monospace';
      g.fillText(
        String(i + 1).padStart(2, '0') + '    ' + f.location + '   /   ' + f.lens + ' mm',
        X,
        Y + 320,
      );
    }
    let link = document.createElement('a');
    link.href = sheet.toDataURL('image/jpeg', 0.93);
    link.download = 'MIDNIGHT-ROLL-' + filmID + '.jpg';
    link.click();
  }
  $('sheetSave').onclick = saveSheet;
  $('newRoll').onclick = () => {
    if (confirm('Стереть текущие кадры и зарядить новую плёнку? Сохрани нужные фотографии заранее.')) {
      roll = [];
      filmID++;
      layoutRoll();
      updateStock();
      storeRoll();
    }
  };
  $('contact').onclick = $('openRoll').onclick = $('closeRoll').onclick = album;
  $('snap').onclick = () => (shutter = true);
  $('shoot').onclick = $('byeCam').onclick = takeMode;
  restoreRoll();
  return { photoKey, takeMode, album, orbitStart, orbit, processShot };
}
